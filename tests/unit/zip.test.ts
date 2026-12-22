import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { crc32, createZip } from "@/lib/domain/zip";

describe("ZIP の作成", () => {
  it("CRC32 は標準の値と一致する", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
    expect(crc32(new Uint8Array())).toBe(0);
  });

  it("日本語のファイル名のまま、unzip で壊れずに展開できる", () => {
    const zip = createZip([{ name: "顧客.csv", data: "\uFEFF会社名\r\n株式会社テスト\r\n" }, { name: "a.txt", data: new Uint8Array([1, 2, 3]) }]);
    const dir = mkdtempSync(path.join(tmpdir(), "zip-"));
    const file = path.join(dir, "t.zip");
    writeFileSync(file, zip);
    let unzip = true;
    try {
      execFileSync("unzip", ["-v"], { stdio: "ignore" });
    } catch {
      unzip = false;
    }
    if (unzip) {
      expect(execFileSync("unzip", ["-tq", file]).toString()).toContain("No errors");
      expect(execFileSync("unzip", ["-p", file, "顧客.csv"]).toString()).toContain("株式会社テスト");
    }
    // 終端レコード：ファイル数
    const view = new DataView(zip.buffer, zip.byteOffset + zip.length - 22);
    expect(view.getUint32(0, true)).toBe(0x06054b50);
    expect(view.getUint16(10, true)).toBe(2);
  });
});
