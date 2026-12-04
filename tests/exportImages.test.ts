import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { createImageLoader } from "../electron/export/images.mjs";
import { documentFromBlockNote } from "../electron/export/model.mjs";
import { writeDocx } from "../electron/export/writers/docx.mjs";
import { writeHtml } from "../electron/export/writers/html.mjs";

// WHAT: pictures stored in Geekspace are put in the file; nothing else is ever fetched (spec R10).
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const url = (n: number) => `http://127.0.0.1:3210/api/storage/${n}`;
const doc = (urls: string[]) => documentFromBlockNote({ title: "T", content: JSON.stringify(urls.map((u) => ({ type: "image", props: { url: u, name: "n", caption: "cap" } }))) });
const reply = (body: Buffer | string) => new Response(new Uint8Array(Buffer.from(body)));
const NAME_ONLY = "An image stored in Geekspace was exported by name only.";

function loader(answer: (u: string) => Response | Promise<Response>, canDecode = () => true) {
  const asked: { url: string; redirect?: string }[] = [];
  const addImages = createImageLoader({ port: () => 3210, canDecode, fetch: async (u: string, init?: { redirect?: string }) => { asked.push({ url: u, redirect: init?.redirect }); return answer(u); } });
  return { addImages, asked };
}

describe("loading pictures", () => {
  it("puts a stored picture in Word and HTML, with its caption and no warning", async () => {
    const { addImages, asked } = loader(() => reply(PNG));
    const out = await addImages(doc([url(1)]));
    expect(out.warnings).toEqual([]);
    expect(asked).toEqual([{ url: url(1), redirect: "error" }]);
    const html = writeHtml(out);
    expect(html).toContain(`<img alt="n" src="data:image/png;base64,${PNG.toString("base64")}">`);
    expect(html).toContain("cap");
    const files = unzipSync(new Uint8Array((await writeDocx(out)).data));
    expect(Object.keys(files).filter((f) => f.startsWith("word/media/") && f.endsWith(".png"))).toHaveLength(1);
    expect(strFromU8(files["word/document.xml"])).toContain("cap");
  });

  it("fetches the same picture once", async () => {
    const { addImages, asked } = loader(() => reply(PNG));
    await addImages(doc([url(1), url(1)]));
    expect(asked).toHaveLength(1);
  });

  it("fetches nothing from the web or from other ports and paths", async () => {
    const { addImages, asked } = loader(() => reply(PNG));
    await addImages(doc(["https://example.com/a.png", "http://127.0.0.1:9999/api/storage/1", "http://127.0.0.1:3210/api/query", "http://localhost:3210/api/storage/1", "file:///etc/passwd", "data:image/png;base64,AAAA"]));
    expect(asked).toEqual([]);
  });

  it("keeps the name and warns when a picture is missing or not a picture", async () => {
    for (const answer of [() => new Response("", { status: 404 }), () => reply("<svg onload=alert(1)>"), () => { throw new Error("down"); }]) {
      const out = await loader(answer).addImages(doc([url(1)]));
      expect(out.warnings).toEqual([NAME_ONLY]);
      expect(writeHtml(out)).not.toContain("<img");
      expect(writeHtml(out)).toContain("Image: n");
    }
  });

  it("names a cut-off picture of any kind, with a warning", async () => {
    const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, 0, 9, 0, 9]), Buffer.alloc(30)]);
    const gif = Buffer.concat([Buffer.from("GIF89a"), Buffer.alloc(30, 1)]);
    const webp = Buffer.concat([Buffer.from("RIFF\x99\0\0\0WEBPVP8X"), Buffer.alloc(14)]);
    for (const bytes of [PNG.subarray(0, 24), PNG.subarray(0, PNG.length - 12), jpeg, gif, webp]) {
      const out = await loader(() => reply(bytes)).addImages(doc([url(1)]));
      expect(out.warnings).toEqual([NAME_ONLY]);
      expect(writeHtml(out)).not.toContain("<img");
    }
    const whole = Buffer.concat([jpeg, Buffer.from([0xff, 0xd9])]);
    expect((await loader(() => reply(whole)).addImages(doc([url(1)]))).warnings).toEqual([]);
  });

  it("names a picture that has the right shape but cannot be drawn", async () => {
    const out = await loader(() => reply(PNG), () => false).addImages(doc([url(1)]));
    expect(out.warnings).toEqual([NAME_ONLY]);
  });

  it("believes the file's own bytes, not the server's label", async () => {
    const out = await loader(() => new Response(new Uint8Array(PNG), { headers: { "content-type": "text/html" } })).addImages(doc([url(1)]));
    expect(writeHtml(out)).toContain("data:image/png");
  });

  it("warns in Word about a picture kind Word cannot hold", async () => {
    const webp = Buffer.concat([Buffer.from("RIFF\x16\0\0\0WEBPVP8X"), Buffer.alloc(14)]);
    const out = await loader(() => reply(webp)).addImages(doc([url(1)]));
    expect(writeHtml(out)).toContain("data:image/webp");
    expect((await writeDocx(out)).warnings).toEqual(["A picture of a kind Word cannot hold was exported by name only."]);
  });

  it("fits a large picture to the page", async () => {
    const big = Buffer.from(PNG);
    big.writeUInt32BE(5000, 16);
    big.writeUInt32BE(2500, 20);
    const out = await loader(() => reply(big)).addImages(doc([url(1)]));
    const xml = strFromU8(unzipSync(new Uint8Array((await writeDocx(out)).data))["word/document.xml"]);
    // 6.5 by 3.25 inches, in Word's units of 914400 to the inch.
    expect(xml).toContain('cx="5943600" cy="2971800"');
  });
});

describe("limits", () => {
  it("accepts 50 pictures and refuses 51", async () => {
    const many = (n: number) => doc(Array.from({ length: n }, (_, i) => url(i)));
    expect((await loader(() => reply(PNG)).addImages(many(50))).warnings).toEqual([]);
    await expect(loader(() => reply(PNG)).addImages(many(51))).rejects.toThrow("more than 50 pictures");
  });
  it("counts every copy of one picture toward both limits", async () => {
    const copies = (n: number) => doc(Array.from({ length: n }, () => url(1)));
    expect((await loader(() => reply(PNG)).addImages(copies(50))).warnings).toEqual([]);
    await expect(loader(() => reply(PNG)).addImages(copies(51))).rejects.toThrow("more than 50 pictures");
    const nine = Buffer.concat([PNG, Buffer.alloc(9 * 1024 * 1024)]);
    await expect(loader(() => reply(nine)).addImages(copies(12))).rejects.toThrow("over 100 MB");
    expect((await loader(() => reply(nine)).addImages(copies(11))).warnings).toEqual([]);
  });
  it("accepts a 10 MB picture and refuses one byte more", async () => {
    const size = (n: number) => Buffer.concat([PNG, Buffer.alloc(n - PNG.length)]);
    const max = 10 * 1024 * 1024;
    expect((await loader(() => reply(size(max))).addImages(doc([url(1)]))).warnings).toEqual([]);
    await expect(loader(() => reply(size(max + 1))).addImages(doc([url(1)]))).rejects.toThrow("over 10 MB");
  });
  it("refuses a picture over 50 megapixels, before anything draws it, whatever its kind", async () => {
    const png = (w: number, h: number) => { const b = Buffer.from(PNG); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20); return b; };
    const gif = (w: number, h: number) => { const b = Buffer.concat([Buffer.from("GIF89a"), Buffer.alloc(30), Buffer.from(";")]); b.writeUInt16LE(w, 6); b.writeUInt16LE(h, 8); return b; };
    const jpeg = (w: number, h: number) => Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, h >> 8, h & 255, w >> 8, w & 255, ...Array(30).fill(0), 0xff, 0xd9]);
    const webp = (w: number, h: number) => { const b = Buffer.concat([Buffer.from("RIFF\x16\0\0\0WEBPVP8X"), Buffer.alloc(14)]); b.writeUIntLE(w - 1, 24, 3); b.writeUIntLE(h - 1, 27, 3); return b; };
    for (const make of [png, gif, jpeg, webp]) {
      let drawn = 0;
      const draw = () => { drawn += 1; return true; };
      expect((await loader(() => reply(make(10_000, 5000)), draw).addImages(doc([url(1)]))).warnings).toEqual([]);
      expect(drawn).toBe(1);
      await expect(loader(() => reply(make(10_000, 5001)), draw).addImages(doc([url(1)]))).rejects.toThrow("over 50 megapixels");
      expect(drawn).toBe(1);
    }
  });
  it("refuses over 200 megapixels in all, counting every copy", async () => {
    const big = Buffer.from(PNG);
    big.writeUInt32BE(10_000, 16);
    big.writeUInt32BE(5000, 20);
    const copies = (n: number) => doc(Array.from({ length: n }, () => url(1)));
    expect((await loader(() => reply(big)).addImages(copies(4))).warnings).toEqual([]);
    await expect(loader(() => reply(big)).addImages(copies(5))).rejects.toThrow("over 200 megapixels");
  });
  it("reads the size of each WebP kind, and names one it cannot read", async () => {
    const head = (kind: string, rest: number[]) => Buffer.concat([Buffer.from(`RIFF\x16\0\0\0WEBP${kind}`), Buffer.from([0, 0, 0, 0, ...rest, ...Array(10 - rest.length).fill(0)])]);
    const lossy = head("VP8 ", [0, 0, 0, 0x9d, 0x01, 0x2a, 3, 0, 4, 0]);
    const lossless = head("VP8L", [0x2f, 2, 0xc0, 0, 0]);
    for (const bytes of [lossy, lossless]) {
      const out = await loader(() => reply(bytes)).addImages(doc([url(1)]));
      expect(out.blocks[0]).toMatchObject({ picture: { type: "webp", width: 3, height: 4 } });
    }
    expect((await loader(() => reply(head("XXXX", []))).addImages(doc([url(1)]))).warnings).toEqual([NAME_ONLY]);
  });
  it("refuses over 100 MB of pictures in all", async () => {
    const nine = Buffer.concat([PNG, Buffer.alloc(9 * 1024 * 1024)]);
    await expect(loader(() => reply(nine)).addImages(doc(Array.from({ length: 12 }, (_, i) => url(i))))).rejects.toThrow("over 100 MB");
  });
});
