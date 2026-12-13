// IRS e-filed returns, straight from the IRS (apps.irs.gov/pub/epostcard/990/xml).
// The IRS publishes every e-filed 990 and 990-PF as XML inside monthly zip batches of 100 to 500 MB, with a yearly
// index of which batch holds which return. Rather than download a whole batch, this reads the batch's table of
// contents from the end of the zip and downloads only the one return's bytes, using HTTP range requests.
import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import { inflateRawSync } from "node:zlib";
import { cached } from "../../lib/http.ts";

const BASE = "https://apps.irs.gov/pub/epostcard/990/xml";
const UA = "crm-utilities/0.1 (open-source grantmaking CRM)";
const digits = (s: string) => s.replace(/\D/g, "");

async function range(url: string, start: number, end: number): Promise<Buffer> {
  const res = await fetch(url, { headers: { "user-agent": UA, range: `bytes=${start}-${end}` }, signal: AbortSignal.timeout(120_000) });
  if (res.status !== 206) throw new Error(`${url} does not support partial downloads (answered ${res.status})`);
  return Buffer.from(await res.arrayBuffer());
}

async function size(url: string): Promise<number> {
  const res = await fetch(url, { method: "HEAD", headers: { "user-agent": UA } });
  if (!res.ok) throw new Error(`${url} answered ${res.status}`);
  return Number(res.headers.get("content-length"));
}

export type IndexRow = { ein: string; taxPeriod: string; name: string; returnType: string; objectId: string; batch: string; year: number };

// Rows of a year's index for one EIN, or for one object id. The index (about 60 to 90 MB) is cached for a week.
export async function findInIndex(year: number, match: { ein?: string; objectId?: string }): Promise<IndexRow[]> {
  const path = await cached(`${BASE}/${year}/index_${year}.csv`, `irs-index-${year}.csv`, 168);
  const out: IndexRow[] = [];
  const ein = match.ein ? digits(match.ein).padStart(9, "0") : null;
  for await (const line of createInterface({ input: createReadStream(path) })) {
    if ((ein && !line.includes(ein)) || (match.objectId && !line.includes(match.objectId))) continue;
    const [, , e, period, , name, type, , objectId, batch] = line.split(",");
    if ((ein && e.padStart(9, "0") !== ein) || (match.objectId && objectId !== match.objectId)) continue;
    out.push({ ein: e, taxPeriod: period, name, returnType: type, objectId, batch, year });
  }
  return out;
}

// One file out of a remote zip, by name suffix, without downloading the rest.
export async function fileFromZip(url: string, nameEndsWith: string): Promise<Buffer> {
  const total = await size(url);
  const tail = await range(url, Math.max(0, total - 66_000), total - 1);
  const eocd = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (eocd < 0) throw new Error("Not a zip file");
  let cdSize = tail.readUInt32LE(eocd + 12), cdOffset = tail.readUInt32LE(eocd + 16);
  if (cdOffset === 0xffffffff || cdSize === 0xffffffff) {           // Zip64: the real offsets sit in the Zip64 end record
    const loc = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 0x06, 0x07]));
    const rec = Number(tail.readBigUInt64LE(loc + 8));
    const z = await range(url, rec, rec + 56 - 1);
    cdSize = Number(z.readBigUInt64LE(40)); cdOffset = Number(z.readBigUInt64LE(48));
  }
  const cd = await range(url, cdOffset, cdOffset + cdSize - 1);
  for (let p = 0; p + 46 <= cd.length && cd.readUInt32LE(p) === 0x02014b50;) {
    const method = cd.readUInt16LE(p + 10), nameLen = cd.readUInt16LE(p + 28), extraLen = cd.readUInt16LE(p + 30), commentLen = cd.readUInt16LE(p + 32);
    let compressed = cd.readUInt32LE(p + 20), local = cd.readUInt32LE(p + 42);
    const name = cd.toString("utf8", p + 46, p + 46 + nameLen);
    if (name.endsWith(nameEndsWith)) {
      if (compressed === 0xffffffff || local === 0xffffffff) {       // Zip64 extra field holds the large values in order
        let e = p + 46 + nameLen;
        const end = e + extraLen;
        while (e < end) {
          const id = cd.readUInt16LE(e), len = cd.readUInt16LE(e + 2);
          if (id === 1) {
            let q = e + 4;
            if (cd.readUInt32LE(p + 24) === 0xffffffff) q += 8;
            if (compressed === 0xffffffff) { compressed = Number(cd.readBigUInt64LE(q)); q += 8; }
            if (local === 0xffffffff) local = Number(cd.readBigUInt64LE(q));
          }
          e += 4 + len;
        }
      }
      const head = await range(url, local, local + 29);
      const dataStart = local + 30 + head.readUInt16LE(26) + head.readUInt16LE(28);
      const data = await range(url, dataStart, dataStart + compressed - 1);
      return method === 8 ? inflateRawSync(data) : data;
    }
    p += 46 + nameLen + extraLen + commentLen;
  }
  throw new Error(`${nameEndsWith} is not in ${url}`);
}

// The XML of one e-filed return by its object id. The id begins with the year it was processed, which names the index.
export async function returnXml(objectId: string): Promise<string> {
  const y = Number(objectId.slice(0, 4));
  for (const year of [y, y - 1, y + 1]) {
    const [row] = await findInIndex(year, { objectId }).catch(() => []);
    if (row) return (await fileFromZip(`${BASE}/${year}/${row.batch}.zip`, `${objectId}_public.xml`)).toString("utf8");
  }
  throw new Error(`Return ${objectId} is not in the IRS index`);
}
