#!/usr/bin/env node
/**
 * Read-only direct SQL Server (TDS) fetcher for KR ERP (LZXP PO_UniMPOToInPrd_SCM).
 * Reads encrypted connection config from local LZXP Viewer app resources in memory only.
 * Never prints credentials or host details.
 */
import fs from "node:fs";
import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Connection, Request, TYPES } from "tedious";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function resolveLzxpSqlDir() {
  const candidates = [
    process.env.LZXP_SQL_DIR,
    path.join(process.env.HOME || "", "Applications/LZXP Viewer 0.2.11.app/Contents/Resources/SQL"),
    "/Applications/LZXP Viewer 0.2.11.app/Contents/Resources/SQL"
  ].filter(Boolean);
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, "ServerConfig.dat")) && fs.existsSync(path.join(dir, "crypto-material.bin"))) {
      return dir;
    }
  }
  throw new Error("LZXP SQL config not found on this Mac.");
}

function decodeServerConfig(sqlDir) {
  const material = fs.readFileSync(path.join(sqlDir, "crypto-material.bin"));
  const encoded = fs.readFileSync(path.join(sqlDir, "ServerConfig.dat"), "utf8").trim();
  const decipher = crypto.createDecipheriv("des-cbc", material.subarray(0, 8), material.subarray(8, 16));
  const plain = Buffer.concat([decipher.update(Buffer.from(encoded, "base64")), decipher.final()]).toString("utf8");
  const line = plain.split(/\r?\n/).find((l) => /data source\s*=/i.test(l)) || "";
  const vals = {};
  for (const m of line.replace(/^.*?(?=data source\s*=)/i, "").matchAll(/(?:^|;)([^;=]+)=([^;]*)/g)) {
    vals[m[1].trim().toLowerCase()] = m[2].trim();
  }
  const ds = (vals["data source"] || "").replace(/^tcp:/i, "");
  const [server, portStr] = ds.split(",");
  if (!server || !vals["initial catalog"] || !vals["user id"]) {
    throw new Error("Incomplete LZXP SQL configuration.");
  }
  return {
    server,
    port: parseInt(portStr || "1433", 10),
    database: vals["initial catalog"],
    userName: vals["user id"],
    password: vals["password"] || ""
  };
}

function formatCellValue(val) {
  if (val === null || val === undefined) return "";
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    const y = val.getUTCFullYear();
    const m = String(val.getUTCMonth() + 1).padStart(2, "0");
    const d = String(val.getUTCDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  return String(val).trim();
}

async function fetchKrRows() {
  const cfg = decodeServerConfig(resolveLzxpSqlDir());
  const custCode = process.env.KR_ERP_CUST_CD || "C0075";
  const now = new Date();
  const start = new Date(Date.UTC(now.getUTCFullYear() - 1, now.getUTCMonth(), 1));
  const startIso = `${start.getUTCFullYear()}-${String(start.getUTCMonth() + 1).padStart(2, "0")}-01`;

  return new Promise((resolve, reject) => {
    const conn = new Connection({
      server: cfg.server,
      authentication: {
        type: "default",
        options: { userName: cfg.userName, password: cfg.password }
      },
      options: {
        port: cfg.port,
        database: cfg.database,
        encrypt: false,
        trustServerCertificate: true,
        readOnlyIntent: true,
        connectTimeout: 12000,
        requestTimeout: 20000
      }
    });

    conn.on("connect", (err) => {
      if (err) return reject(new Error(`KR SQL connect failed: ${err.message}`));
      const rows = [];
      const req = new Request(
        "EXEC dbo.PO_UniMPOToInPrd_SCM @OffCd, @custCd, @scmCustCd, @sDt, @eDt, @slipFg, @sta, @pdCd",
        (qErr) => {
          conn.close();
          if (qErr) return reject(new Error(`KR SQL query failed: ${qErr.message}`));
          resolve(rows);
        }
      );
      req.addParameter("OffCd", TYPES.VarChar, custCode);
      req.addParameter("custCd", TYPES.VarChar, "");
      req.addParameter("scmCustCd", TYPES.VarChar, custCode);
      req.addParameter("sDt", TYPES.VarChar, startIso);
      req.addParameter("eDt", TYPES.VarChar, "2999-01-01");
      req.addParameter("slipFg", TYPES.VarChar, "");
      req.addParameter("sta", TYPES.VarChar, "1");
      req.addParameter("pdCd", TYPES.VarChar, "");

      req.on("row", (columns) => {
        const obj = {};
        for (const col of columns) {
          const v = formatCellValue(col.value);
          if (v !== "") obj[col.metadata.colName] = v;
        }
        if (Object.keys(obj).length > 0) rows.push(obj);
      });
      conn.execSql(req);
    });

    conn.on("error", (err) => reject(new Error(`KR SQL error: ${err.message}`)));
    conn.connect();
  });
}

try {
  const rows = await fetchKrRows();
  process.stdout.write(JSON.stringify({ source: "LZXP_DIRECT_TDS", rowCount: rows.length, rows }));
} catch (err) {
  process.stderr.write(`${err?.message || err}\n`);
  process.exit(1);
}
