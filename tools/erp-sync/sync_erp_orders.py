#!/usr/bin/env python3
"""
Unified read-only headless ERP sync tool for Seungjin Inventory System (수주현황).
Works 100% WITHOUT opening any desktop ERP app:
  - jeonghun: Direct HTTP session to http://coerp.jeong-hun.co.kr/ -> /list.do?fid=PODA + JPEG thumbnails
  - kr:       Direct read-only SQL Server (TDS) query via fetch_kr_direct.mjs (PO_UniMPOToInPrd_SCM)
  - jangup:   Direct read-only Delphi ScktSrvr (port 271) + binary CDS parser (fsp_입고접수관리 @작업구분=0)

Also supports --file fallback for KR/JangUp and --daemon mode for automatic background sync
+ instant web-triggered sync requests ("전체 동기화" button).
Credentials are read from macOS Keychain / local ERP app configs in memory only (never logged or committed).
"""

import argparse
import base64
import configparser
import csv
import datetime
import hashlib
import html
import http.cookiejar
import json
import os
import re
import socket
import struct
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent

GATEWAYS = {
    "dev": {
        "url": "https://lponwunagtixddwqkzxx.supabase.co/functions/v1/seungjin-dev-gateway",
        "apikey": "sb_publishable_kjj59xENATbzJwnUlKsmGg_uA5lwI0R",
    },
    "prod": {
        "url": "https://zicvuuzpzcfeeegwhmif.supabase.co/functions/v1/seungjin-dev-gateway",
        "apikey": "sb_publishable_sLam9G9WsRekLtl11pw0Mw_sXAv0fVN",
    },
}


def keychain_get(service: str, account: str) -> str:
    proc = subprocess.run(
        ["/usr/bin/security", "find-generic-password", "-s", service, "-a", account, "-w"],
        capture_output=True,
        text=True,
    )
    if proc.returncode != 0:
        return ""
    return proc.stdout.strip()


def keychain_set(service: str, account: str, secret: str) -> None:
    proc = subprocess.run(
        ["/usr/bin/security", "add-generic-password", "-U", "-s", service, "-a", account, "-w", secret],
        capture_output=True,
        text=True,
    )
    if proc.returncode != 0:
        err_msg = (proc.stderr or proc.stdout or "").strip()
        raise RuntimeError(f"macOS Keychain 저장 실패 (service={service}, rc={proc.returncode}): {err_msg}")


def strip_tags(raw: str) -> str:
    text = re.sub(r"<br\s*/?>", " ", raw or "", flags=re.I)
    text = re.sub(r"<[^>]*>", " ", text)
    text = html.unescape(text)
    return re.sub(r"\s+", " ", text).strip()


def normalize_date(value: str) -> str:
    s = str(value or "").strip()
    if not s:
        return ""
    m = re.match(r"^(\d{4})\s*[-./]\s*(\d{1,2})\s*[-./]\s*(\d{1,2})", s)
    if m:
        return f"{m.group(1)}-{int(m.group(2)):02d}-{int(m.group(3)):02d}"
    m = re.match(r"^(\d{4})(\d{2})(\d{2})$", s)
    if m:
        return f"{m.group(1)}-{m.group(2)}-{m.group(3)}"
    m = re.match(r"^(\d{1,2})/(\d{1,2})/(\d{4})", s)
    if m:
        return f"{m.group(3)}-{int(m.group(1)):02d}-{int(m.group(2)):02d}"
    return ""


def parse_qty(value) -> int:
    if isinstance(value, (int, float)):
        return max(0, int(value))
    s = str(value or "").replace(",", "").strip()
    m = re.search(r"-?\d+(?:\.\d+)?", s)
    return max(0, int(float(m.group(0)))) if m else 0


# ---------------------------------------------------------------------------
# 1. Jeong-Hun Web ERP (HTTP read-only)
# ---------------------------------------------------------------------------

def fetch_jeonghun_orders(account: str, password: str, base_url: str = "http://coerp.jeong-hun.co.kr") -> list:
    cj = http.cookiejar.CookieJar()
    opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(cj))
    login_data = urllib.parse.urlencode({"account": account, "password": password}).encode("utf-8")
    req = urllib.request.Request(
        f"{base_url}/login.do",
        data=login_data,
        headers={"Content-Type": "application/x-www-form-urlencoded"},
        method="POST",
    )
    opener.open(req, timeout=20).read()

    all_rows = []
    total_pages = 1
    page = 1
    while page <= min(total_pages, 10):
        url = f"{base_url}/list.do?fid=PODA" if page == 1 else f"{base_url}/list.do?fid=PODA&PODA_pageno={page}"
        page_html = opener.open(url, timeout=20).read().decode("utf-8", errors="replace")
        if 'id="login_form"' in page_html:
            raise RuntimeError("정훈 ERP 로그인 인증에 실패했습니다.")
        pm = re.search(r"\[\s*(\d+)\s*/\s*(\d+)\s*\]", page_html)
        if pm:
            total_pages = int(pm.group(2))

        for tr_m in re.finditer(r"<tr\b[^>]*>([\s\S]*?)</tr>", page_html, flags=re.I):
            tr = tr_m.group(1)
            spans = re.findall(r'<span\b[^>]*id="(\d+)_([a-zA-Z0-9_]+)_value"[^>]*>([\s\S]*?)</span>', tr, flags=re.I)
            if not spans:
                continue
            row_id = spans[0][0]
            fields = {name: strip_tags(val) for _, name, val in spans}
            if not fields.get("sujuNum") and not fields.get("sujuProductName"):
                continue

            thumb_m = re.search(r"file\.do\?[^\"'<>]*id=(\d+)", tr, flags=re.I)
            file_id = thumb_m.group(1) if thumb_m else ""
            tds = [strip_tags(td) for td in re.findall(r"<td\b[^>]*>([\s\S]*?)</td>", tr, flags=re.I)]
            process_note = tds[20] if len(tds) >= 21 else ""

            order_qty = parse_qty(fields.get("quantity"))
            delivered_qty = parse_qty(fields.get("completeQuantity"))
            remain_raw = fields.get("remainQuantity", "")
            remain_qty = parse_qty(remain_raw) if remain_raw != "" else max(0, order_qty - delivered_qty)

            part_summary = " · ".join(x for x in [fields.get("partName", ""), fields.get("shareProductName", "")] if x)
            note_parts = [
                fields.get("standard", ""),
                process_note if process_note and process_note != fields.get("description", "") else "",
                fields.get("description", ""),
                f"이동: {fields['nextProcessCompanyName']}" if fields.get("nextProcessCompanyName") else "",
            ]
            all_rows.append({
                "orderKey": f"jeonghun:{row_id}",
                "externalOrderNo": fields.get("sujuNum", ""),
                "orderDate": normalize_date(fields.get("orderDate", "")),
                "expectedInboundDate": normalize_date(fields.get("preProcessOrderRequestDeliveryDate", "")),
                "dueDate": normalize_date(fields.get("requestDeliveryDate", "")),
                "productCode": "",
                "productName": fields.get("sujuProductName", ""),
                "partName": part_summary,
                "processName": fields.get("processType", ""),
                "orderQuantity": order_qty,
                "deliveredQuantity": delivered_qty,
                "remainingQuantity": remain_qty,
                "note": " / ".join(x for x in note_parts if x),
                "status": fields.get("isConfirm", "") or "진행중",
                "photoUrl": "",
                "_fileId": file_id,
                "rawPayload": {**fields, "rowId": row_id, "fileId": file_id, "processNote": process_note},
            })
        page += 1

    thumb_cache = {}
    for row in all_rows:
        fid = row.pop("_fileId", "")
        if not fid:
            continue
        if fid in thumb_cache:
            row["photoUrl"] = thumb_cache[fid]
            continue
        if len(thumb_cache) >= 40:
            continue
        try:
            res = opener.open(f"{base_url}/file.do?action=thumb&id={fid}&type=.jpg", timeout=10)
            blob = res.read()
            if 0 < len(blob) <= 35000:
                b64 = base64.b64encode(blob).decode("ascii")
                data_uri = f"data:image/jpeg;base64,{b64}"
                thumb_cache[fid] = data_uri
                row["photoUrl"] = data_uri
        except Exception:
            pass

    return all_rows


# ---------------------------------------------------------------------------
# 2. KR Direct TDS Fetcher (Zero App, Zero Wine)
# ---------------------------------------------------------------------------

def fetch_kr_direct_rows() -> list:
    node_bin = os.environ.get("NODE_BIN") or ("/usr/local/bin/node" if Path("/usr/local/bin/node").exists() else "node")
    script = SCRIPT_DIR / "fetch_kr_direct.mjs"
    if not script.exists():
        raise RuntimeError(f"Missing KR direct fetcher: {script}")
    proc = subprocess.run(
        [node_bin, "--openssl-legacy-provider", str(script)],
        capture_output=True,
        text=True,
        timeout=35,
    )
    if proc.returncode != 0:
        err = (proc.stderr or proc.stdout or "").strip()
        raise RuntimeError(f"케이알 직접 조회 실패: {err[:300]}")
    payload = json.loads(proc.stdout)
    return payload.get("rows", []) if isinstance(payload, dict) else []


# ---------------------------------------------------------------------------
# 3. JangUp Direct Delphi ScktSrvr + Binary CDS Fetcher (Zero App, Zero Wine)
# ---------------------------------------------------------------------------

def _rc4_drop(key_b: bytes, data: bytes, drop: int) -> bytes:
    s = list(range(256))
    j = 0
    klen = len(key_b)
    for i in range(256):
        j = (j + s[i] + key_b[i % klen]) & 0xFF
        s[i], s[j] = s[j], s[i]
    i = j = 0
    out = bytearray()
    for n in range(drop + len(data)):
        i = (i + 1) & 0xFF
        j = (j + s[i]) & 0xFF
        s[i], s[j] = s[j], s[i]
        k = s[(s[i] + s[j]) & 0xFF]
        if n >= drop:
            out.append(data[n - drop] ^ k)
    return bytes(out)


def _pe_rva_to_off(pe_bytes: bytes, rva: int) -> int:
    pe_off = struct.unpack_from("<I", pe_bytes, 0x3C)[0]
    nsec = struct.unpack_from("<H", pe_bytes, pe_off + 6)[0]
    opt_sz = struct.unpack_from("<H", pe_bytes, pe_off + 20)[0]
    sec_off = pe_off + 24 + opt_sz
    for i in range(nsec):
        o = sec_off + i * 40
        va = struct.unpack_from("<I", pe_bytes, o + 12)[0]
        rsize = struct.unpack_from("<I", pe_bytes, o + 16)[0]
        raw = struct.unpack_from("<I", pe_bytes, o + 20)[0]
        if va <= rva < va + rsize:
            return raw + (rva - va)
    raise ValueError(f"RVA 0x{rva:x} out of range")


def _resolve_jangup_endpoint() -> tuple:
    # 1) Prefer JangUp Viewer app's endpoint-config.json (plain host/port metadata, no credentials)
    endpoint_candidates = [
        Path.home() / "Applications/JangUp Viewer.app/Contents/Resources/endpoint-config.json",
        Path("/Applications/JangUp Viewer.app/Contents/Resources/endpoint-config.json"),
    ]
    for ep in endpoint_candidates:
        if ep.exists():
            cfg = json.loads(ep.read_text(encoding="utf-8"))
            if cfg.get("host") and cfg.get("port"):
                return str(cfg["host"]), int(cfg["port"])

    # 2) Fallback: decode UserInfo.ini + FrameEnc.bpl from local JangUp ERP folder or zip
    erp_dir = Path.home() / "Library/Application Support/JangUp-Viewer-1.0/ERP"
    fe_bytes = ini_bytes = None
    if (erp_dir / "FrameEnc.bpl").exists() and (erp_dir / "UserInfo.ini").exists():
        fe_bytes = (erp_dir / "FrameEnc.bpl").read_bytes()
        ini_bytes = (erp_dir / "UserInfo.ini").read_bytes()
    else:
        zpath = Path.home() / "Projects/JangUp-Viewer/original-inputs/JangUpFSMes-win-2026-12-29.zip"
        if zpath.exists():
            with zipfile.ZipFile(zpath) as zf:
                fe_bytes = zf.read(next(n for n in zf.namelist() if n.lower().endswith("frameenc.bpl")))
                ini_bytes = zf.read(next(n for n in zf.namelist() if n.lower().endswith("userinfo.ini")))
    if not fe_bytes or not ini_bytes:
        raise RuntimeError("장업 ERP 서버 접속 설정을 찾을 수 없습니다.")

    off = _pe_rva_to_off(fe_bytes, 0x2228)
    clen = struct.unpack_from("<I", fe_bytes, off - 4)[0]
    key = fe_bytes[off:off + clen * 2].decode("utf-16le")
    cp = configparser.ConfigParser()
    cp.read_string(ini_bytes.decode("utf-16"))
    vals = cp[cp.sections()[0]]
    h = None
    drop = 0
    for enc in ("utf-16le", "utf-8", "cp949"):
        for d in (0, 256, 512, 768, 1024, 1536, 3072):
            cand = hashlib.sha1(key.encode(enc)).digest()
            plain = _rc4_drop(cand, base64.b64decode(vals["ODBCDriver"]), d)
            try:
                txt = plain.decode("utf-16le")
            except Exception:
                continue
            if "SQL" in txt and all(32 <= ord(ch) < 127 for ch in txt):
                h, drop = cand, d
                break
        if h:
            break
    if not h:
        raise RuntimeError("장업 설정 복호화에 실패했습니다.")

    def dec(name: str) -> str:
        v = vals[name]
        return _rc4_drop(h, base64.b64decode(v + "=" * ((-len(v)) % 4)), drop).decode("utf-16le")

    return dec("서버주소"), int(dec("소켓서버포트"))


def _sckt_v_int(n: int) -> bytes:
    return struct.pack("<Ii", 0x0003, n)


def _sckt_v_i8(n: int) -> bytes:
    return struct.pack("<Ib", 0x0010, n)


def _sckt_v_str(s: str) -> bytes:
    return struct.pack("<II", 0x0008, len(s)) + s.encode("utf-16le")


def _sckt_v_bool(b: bool) -> bytes:
    return struct.pack("<IH", 0x000B, 0xFFFF if b else 0)


def _sckt_v_empty() -> bytes:
    return struct.pack("<I", 0x0000)


def _sckt_v_byref_empty() -> bytes:
    return struct.pack("<I", 0x00030000)


def _sckt_v_byref_int(n: int) -> bytes:
    return struct.pack("<Ii", 0x00010003, n)


def _sckt_write_var_array(items: list, byref: bool = False) -> bytes:
    vtype = (0x00030000 if byref else 0) | 0x200C
    out = bytearray(struct.pack("<IIIi", vtype, 1, 0, len(items) - 1))
    for item in items:
        out.extend(item)
    return bytes(out)


def _sckt_read_variant(buf: bytes, pos: int):
    vtype_full = struct.unpack_from("<I", buf, pos)[0]
    pos += 4
    vtype = vtype_full & 0xFFFF
    if vtype & 0x2000:
        elem_type = vtype & 0x0FFF
        dims = struct.unpack_from("<I", buf, pos)[0]
        pos += 4
        total = 1
        for _ in range(dims):
            lb, hb = struct.unpack_from("<ii", buf, pos)
            pos += 8
            total *= (hb - lb + 1)
        if elem_type == 0x0011:
            return ("bytes", buf[pos:pos + total]), pos + total
        if elem_type == 0x000C:
            items = []
            for _ in range(total):
                val, pos = _sckt_read_variant(buf, pos)
                items.append(val)
            return ("array", items), pos
        raise ValueError(f"Unsupported SafeArray elem_type 0x{elem_type:x}")
    if vtype in (0x0000, 0x0001):
        return None, pos
    if vtype == 0x0002:
        return struct.unpack_from("<h", buf, pos)[0], pos + 2
    if vtype == 0x0003:
        return struct.unpack_from("<i", buf, pos)[0], pos + 4
    if vtype == 0x0005:
        return struct.unpack_from("<d", buf, pos)[0], pos + 8
    if vtype == 0x0008:
        clen = struct.unpack_from("<I", buf, pos)[0]
        pos += 4
        return buf[pos:pos + clen * 2].decode("utf-16le"), pos + clen * 2
    if vtype == 0x000B:
        return bool(struct.unpack_from("<H", buf, pos)[0]), pos + 2
    if vtype == 0x0010:
        return struct.unpack_from("<b", buf, pos)[0], pos + 1
    if vtype == 0x0011:
        return buf[pos], pos + 1
    raise ValueError(f"Unsupported SConnect variant 0x{vtype_full:08x}")


def _sckt_rpc(sock: socket.socket, action: int, payload: bytes) -> tuple:
    sock.sendall(struct.pack("<II", 0xDA00 | action, len(payload)) + payload)
    hdr = b""
    while len(hdr) < 8:
        chunk = sock.recv(8 - len(hdr))
        if not chunk:
            raise EOFError("JangUp ScktSrvr connection closed while reading header")
        hdr += chunk
    sig, plen = struct.unpack("<II", hdr)
    body = b""
    while len(body) < plen:
        chunk = sock.recv(plen - len(body))
        if not chunk:
            raise EOFError("JangUp ScktSrvr connection closed while reading body")
        body += chunk
    return sig, body


def _decode_delphi_bcd(b: bytes) -> str:
    b = b.ljust(18, b"\x00")
    prec = b[0]
    neg = bool(b[1] & 0x80)
    places = b[1] & 0x3F
    digits = []
    for byte in b[2:]:
        digits.append(str((byte >> 4) & 0xF))
        digits.append(str(byte & 0xF))
    s = "".join(digits[:prec]) if prec else "".join(digits)
    if places > 0:
        if len(s) <= places:
            s = "0" * (places - len(s) + 1) + s
        s = s[:-places] + "." + s[-places:]
        s = s.rstrip("0").rstrip(".")
    s = s.lstrip("0") or "0"
    if s.startswith("."):
        s = "0" + s
    return ("-" if neg and s != "0" else "") + s


def _decode_cds_datetime(val_ms: float) -> str:
    if not val_ms or val_ms <= 0:
        return ""
    days = int(val_ms // 86400000)
    if days < 1 or days > 3652059:
        return ""
    return (datetime.date(1, 1, 1) + datetime.timedelta(days=days - 1)).isoformat()


def parse_delphi_cds(raw: bytes) -> list:
    if len(raw) < 28:
        return []
    cds = raw[4:] if raw[4:8] == b"\x96\x19\xe0\xbd" else raw
    if cds[0:4] != b"\x96\x19\xe0\xbd":
        return []
    _magic, _ver, hlen, cols, rows, _props, data_off = struct.unpack_from("<IIIHIIH", cds, 0)
    if rows == 0:
        return []
    pos = hlen
    col_defs = []
    for _ in range(cols):
        nlen = cds[pos]
        pos += 1
        name = cds[pos:pos + nlen].decode("utf-8", errors="replace")
        pos += nlen
        fsize, ftype, _fflags, acnt = struct.unpack_from("<HHHH", cds, pos)
        pos += 8
        for _ in range(acnt):
            anlen = cds[pos]
            pos += 1 + anlen
            asize, atype = struct.unpack_from("<HH", cds, pos)
            pos += 4
            if atype in (0x0049, 0x004A, 0x004B):
                alen = int.from_bytes(cds[pos:pos + asize], "little")
                pos += asize + alen
            else:
                pos += asize
        col_defs.append((name, fsize, ftype))

    rpos = data_off
    bm_len = (cols * 2 + 7) // 8
    out = []
    for _ in range(rows):
        if rpos + 1 + bm_len > len(cds):
            break
        rpos += 1  # status byte
        bm = cds[rpos:rpos + bm_len]
        rpos += bm_len
        row = {}
        for ci, (name, fsize, ftype) in enumerate(col_defs):
            bits = (bm[ci // 4] >> ((ci % 4) * 2)) & 0x3
            if bits != 0:
                row[name] = ""
                continue
            if ftype == 0x0001:
                row[name] = str(int.from_bytes(cds[rpos:rpos + fsize], "little", signed=True))
                rpos += fsize
            elif ftype == 0x0002:
                row[name] = str(int.from_bytes(cds[rpos:rpos + fsize], "little", signed=False))
                rpos += fsize
            elif ftype == 0x0003:
                row[name] = "True" if int.from_bytes(cds[rpos:rpos + fsize], "little") else "False"
                rpos += fsize
            elif ftype == 0x0004:
                row[name] = str(struct.unpack_from("<d", cds, rpos)[0])
                rpos += fsize
            elif ftype in (0x0005, 0x0012):
                row[name] = _decode_delphi_bcd(cds[rpos:rpos + 18])
                rpos += 18
            elif ftype == 0x0008:
                row[name] = _decode_cds_datetime(struct.unpack_from("<d", cds, rpos)[0])
                rpos += fsize
            elif ftype == 0x0049:
                slen = int.from_bytes(cds[rpos:rpos + fsize], "little")
                rpos += fsize
                row[name] = cds[rpos:rpos + slen].rstrip(b"\x00").decode("utf-8", errors="replace").strip()
                rpos += slen
            elif ftype == 0x004A:
                slen = int.from_bytes(cds[rpos:rpos + fsize], "little")
                rpos += fsize
                row[name] = cds[rpos:rpos + slen].decode("utf-16le", errors="replace").rstrip("\x00").strip()
                rpos += slen
            elif ftype == 0x004B:
                slen = int.from_bytes(cds[rpos:rpos + fsize], "little")
                rpos += fsize
                row[name] = cds[rpos:rpos + slen].decode("utf-8", errors="replace").strip()
                rpos += slen
            else:
                raise ValueError(f"Unknown CDS field type 0x{ftype:04x} ({name})")
        out.append(row)
    return out


def fetch_jangup_direct_rows() -> list:
    host, port = _resolve_jangup_endpoint()
    partner_id = os.environ.get("JANGUP_ERP_ID") or "000155"
    sites = [s.strip() for s in (os.environ.get("JANGUP_ERP_SITES") or "0101,0103").split(",") if s.strip()]

    today = datetime.date.today()
    y, m = today.year, today.month - 3
    while m <= 0:
        m += 12
        y -= 1
    start_dt = f"{y:04d}-{m:02d}-01"
    end_dt = today.strftime("%Y-%m-%d")

    all_rows = []
    seen_keys = set()
    sock = socket.create_connection((host, port), timeout=15)
    try:
        sig, body = _sckt_rpc(sock, 0x04, _sckt_v_str("{D13BE566-4DA0-4D13-9396-1D4DB1188C16}"))
        if sig != (0xDB00 | 0x04) or len(body) < 8:
            raise RuntimeError("장업 ScktSrvr 객체 생성 실패")
        _, obj_id = struct.unpack_from("<II", body, 0)

        # Resolve and call 프로시져사용준비('fsp_입고접수관리')
        _, body_id = _sckt_rpc(sock, 0x03, _sckt_v_int(obj_id) + _sckt_v_str("프로시져사용준비"))
        dispid_prep = struct.unpack_from("<i", body_id, 12)[0]
        _sckt_rpc(
            sock,
            0x02,
            _sckt_v_int(obj_id) + _sckt_v_int(dispid_prep) + _sckt_v_int(1) + _sckt_v_bool(True)
            + _sckt_v_int(2) + _sckt_v_int(0) + _sckt_v_byref_empty() + _sckt_v_str("fsp_입고접수관리"),
        )

        # Fetch parameter metadata (AS_GetParams = 20000004)
        _, body_gp = _sckt_rpc(
            sock,
            0x02,
            _sckt_v_int(obj_id) + _sckt_v_int(20000004) + _sckt_v_int(1) + _sckt_v_bool(True)
            + _sckt_v_int(2) + _sckt_v_int(0) + _sckt_v_byref_empty() + _sckt_v_str("dsp_fsp_입고접수관리"),
        )
        _hr, pos = _sckt_read_variant(body_gp, 0)
        params_val, _ = _sckt_read_variant(body_gp, pos)

        # Strictly read-only query (@작업구분 = 0: 발주상세목록가져오기) for each site
        for site in sites:
            pv = {
                "@작업구분": 0,
                "@회사사업장": site,
                "@발주일자첫": start_dt,
                "@발주일자끝": end_dt,
                "@품목코드": "",
                "@품명": "",
                "@거래처": partner_id,
                "@계정구분": "",
                "@발주번호": "",
                "@공정코드": "",
                "@영업부서": "",
                "@작업자아이디": partner_id,
                "@호출화면": "TFS입고접수갱신",
            }
            packed = []
            for item in params_val[1]:
                pname, _v, dt, pt, sz, pr, sc = item[1]
                if pname in pv:
                    v = pv[pname]
                    vb = _sckt_v_int(v) if isinstance(v, int) else _sckt_v_str(v)
                else:
                    vb = _sckt_v_empty()
                packed.append(_sckt_write_var_array([
                    _sckt_v_str(pname), vb, _sckt_v_i8(dt), _sckt_v_i8(pt),
                    _sckt_v_int(sz), _sckt_v_int(pr), _sckt_v_int(sc),
                ]))
            pl = (
                _sckt_v_int(obj_id) + _sckt_v_int(20000001) + _sckt_v_int(1) + _sckt_v_bool(True)
                + _sckt_v_int(7) + _sckt_v_int(0)
                + _sckt_v_byref_empty()
                + _sckt_write_var_array(packed, byref=True)
                + _sckt_v_str("")
                + _sckt_v_int(3)
                + _sckt_v_byref_int(0)
                + _sckt_v_int(-1)
                + _sckt_v_str("dsp_fsp_입고접수관리")
            )
            _, br = _sckt_rpc(sock, 0x02, pl)
            hr_r, pos_r = _sckt_read_variant(br, 0)
            res_r, _ = _sckt_read_variant(br, pos_r)
            if hr_r != 0 or not isinstance(res_r, tuple) or res_r[0] != "bytes":
                continue
            for r in parse_delphi_cds(res_r[1]):
                dedupe = f"{r.get('발주키', '')}_{r.get('상세키', '')}"
                if dedupe != "_" and dedupe in seen_keys:
                    continue
                seen_keys.add(dedupe)
                all_rows.append(r)
    finally:
        sock.close()

    return all_rows


# ---------------------------------------------------------------------------
# Tabular File Fallback & Row Normalizers
# ---------------------------------------------------------------------------

def load_tabular_file(path: Path) -> list:
    raw = path.read_bytes()
    if path.suffix.lower() == ".json":
        obj = json.loads(raw.decode("utf-8"))
        return obj.get("rows", obj) if isinstance(obj, dict) else obj
    text = None
    for enc in ("utf-8-sig", "cp949", "euc-kr", "utf-16"):
        try:
            text = raw.decode(enc)
            break
        except UnicodeDecodeError:
            continue
    if text is None:
        text = raw.decode("utf-8", errors="replace")
    if "<table" in text.lower():
        trs = re.findall(r"<tr\b[^>]*>([\s\S]*?)</tr>", text, flags=re.I)
        rows = []
        headers = []
        for tr in trs:
            cells = [strip_tags(c) for c in re.findall(r"<t[hd]\b[^>]*>([\s\S]*?)</t[hd]>", tr, flags=re.I)]
            if not any(cells):
                continue
            if not headers:
                headers = cells
            else:
                rows.append({headers[i]: cells[i] if i < len(cells) else "" for i in range(len(headers))})
        return rows
    lines = [ln for ln in text.splitlines() if ln.strip()]
    if not lines:
        return []
    if "\t" in lines[0]:
        headers = [h.strip() for h in lines[0].split("\t")]
        expected_tabs = len(headers) - 1
        stitched = []
        buf = ""
        for ln in lines[1:]:
            buf = ln if not buf else (buf + " " + ln.strip())
            if buf.count("\t") >= expected_tabs:
                stitched.append(buf)
                buf = ""
        if buf and buf.count("\t") >= max(1, expected_tabs // 2):
            stitched.append(buf)
        rows = []
        for ln in stitched:
            cols = ln.split("\t")
            rows.append({headers[i]: cols[i].strip() if i < len(cols) else "" for i in range(len(headers))})
        return rows
    reader = csv.DictReader(lines, delimiter=",")
    return list(reader)


def pick_first(row: dict, keys: list) -> str:
    lower_map = {str(k).strip().lower(): v for k, v in row.items()}
    for k in keys:
        if k in row and str(row[k] or "").strip():
            return str(row[k]).strip()
        lk = k.lower()
        if lk in lower_map and str(lower_map[lk] or "").strip():
            return str(lower_map[lk]).strip()
    return ""


def normalize_kr_rows(raw_rows: list) -> list:
    out = []
    for idx, r in enumerate(raw_rows):
        if not isinstance(r, dict):
            continue
        order_no = pick_first(r, ["수주번호", "cc_poid", "cc_spoid", "pono", "po_no", "cc_pono", "ordno", "발주번호"])
        seq = pick_first(r, ["poseq", "po_seq", "항번"])
        prod_code = pick_first(r, ["품목코드", "cc_pdcd", "itemcd", "pdcd", "제품코드"])
        prod_name = pick_first(r, ["품목명", "cc_pdnm", "itemnm", "pdnm", "품명", "제품명"])
        if not order_no and not prod_name:
            continue
        key = f"{order_no}_{seq}" if (order_no and seq) else (order_no or f"row_{idx}")
        order_qty = parse_qty(pick_first(r, ["수주수량", "cc_qty", "cc_eaqty", "poqty", "ordqty", "qty", "발주수량", "발주량"]))
        deliv_qty = parse_qty(pick_first(r, ["출하수량", "합격수량", "cc_iqqty", "cc_qcokqty", "inqty", "delivqty", "입고수량", "납품수량", "입고량"]))
        rem_raw = pick_first(r, ["미입고량", "출하잔량", "janqty", "eajanqty", "remqty", "miqty", "잔량", "미납수량", "미입고수량"])
        rem_qty = parse_qty(rem_raw) if rem_raw != "" else max(0, order_qty - deliv_qty)
        part_parts = [
            pick_first(r, ["거래처명", "cc_ordcustnm"]),
            pick_first(r, ["cc_spec1", "partnm", "부품명", "자재명"]),
        ]
        note_parts = [
            pick_first(r, ["규격", "cc_std", "spec", "사양"]),
            pick_first(r, ["비고", "cc_urmk", "rmk", "bigo", "특이사항"]),
            f"후공정:{pick_first(r, ['후공정', 'cc_nextproc'])}" if pick_first(r, ["후공정", "cc_nextproc"]) else "",
            f"납품처:{pick_first(r, ['납품처', 'pd_delivloc'])}" if pick_first(r, ["납품처", "pd_delivloc"]) else "",
        ]
        out.append({
            "orderKey": f"kr:{key}",
            "externalOrderNo": f"{order_no}-{seq}" if (order_no and seq) else order_no,
            "orderDate": normalize_date(pick_first(r, ["수주일자", "cc_podt", "podt", "orddt", "발주일자"])),
            "expectedInboundDate": normalize_date(pick_first(r, ["입고일자(반출건)", "출하일자", "cc_indt", "indt", "planindt", "입고일자", "예상입고일자"])),
            "dueDate": normalize_date(pick_first(r, ["납기일자", "cc_delivdt", "delivdt", "duedt", "완료요청일자", "입고요청일자"])),
            "productCode": prod_code,
            "productName": prod_name,
            "partName": " · ".join(x for x in part_parts if x),
            "processName": pick_first(r, ["색상", "cc_color", "pd_color", "procnm", "gongnm", "공정", "공정명", "유형"]),
            "orderQuantity": order_qty,
            "deliveredQuantity": deliv_qty,
            "remainingQuantity": rem_qty,
            "note": " / ".join(x for x in note_parts if x),
            "status": pick_first(r, ["statnm", "상태", "cc_status", "status"]) or "진행중",
            "rawPayload": r,
        })
    return out


def normalize_jangup_rows(raw_rows: list) -> list:
    out = []
    for idx, r in enumerate(raw_rows):
        if not isinstance(r, dict):
            continue
        po_key = pick_first(r, ["발주키", "발주번호"])
        detail_key = pick_first(r, ["상세키", "발주항번", "순번"])
        order_no = pick_first(r, ["발주번호", "발주키"])
        prod_name = re.sub(r"\s+", " ", pick_first(r, ["품명", "제품명"])).strip()
        if not order_no and not prod_name:
            continue
        key = f"{po_key}_{detail_key}" if (po_key and detail_key) else (po_key or f"row_{idx}")
        order_qty = parse_qty(pick_first(r, ["발주수량", "수량"]))
        deliv_qty = parse_qty(pick_first(r, ["입고량", "납품수량"]))
        rem_raw = pick_first(r, ["잔량", "가능수량", "미납수량"])
        rem_qty = parse_qty(rem_raw) if rem_raw != "" else max(0, order_qty - deliv_qty)
        part_parts = [
            re.sub(r"\s+", " ", pick_first(r, ["완제품명", "제품명"])).strip(),
            pick_first(r, ["부품분류"]),
        ]
        note_parts = [
            f"사출:{pick_first(r, ['사출색상', '색상'])}" if pick_first(r, ["사출색상", "색상"]) else "",
            f"후가공:{pick_first(r, ['후가공색상', '색상2'])}" if pick_first(r, ["후가공색상", "색상2"]) else "",
            pick_first(r, ["변경비고", "비고"]),
            pick_first(r, ["영업부서명", "영업부서"]),
        ]
        out.append({
            "orderKey": f"jangup:{key}",
            "externalOrderNo": f"{order_no}-{detail_key}" if (order_no and detail_key) else order_no,
            "orderDate": normalize_date(pick_first(r, ["발주일자"])),
            "expectedInboundDate": normalize_date(pick_first(r, ["입고일자", "제조일자"])),
            "dueDate": normalize_date(pick_first(r, ["납기일자", "입고요청일자"])),
            "productCode": pick_first(r, ["품목코드", "제품코드"]),
            "productName": prod_name,
            "partName": " · ".join(x for x in part_parts if x and x != prod_name),
            "processName": pick_first(r, ["공정명", "공정"]),
            "orderQuantity": order_qty,
            "deliveredQuantity": deliv_qty,
            "remainingQuantity": rem_qty,
            "note": " / ".join(x for x in note_parts if x),
            "status": "진행중",
            "rawPayload": r,
        })
    return out


# ---------------------------------------------------------------------------
# Gateway Upload & Sync Request Daemon
# ---------------------------------------------------------------------------

def gateway_post(env: str, action: str, payload: dict, token: str = "") -> dict:
    cfg = GATEWAYS[env]
    headers = {
        "apikey": cfg["apikey"],
        "Content-Type": "application/json",
    }
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(
        cfg["url"],
        data=json.dumps({"action": action, "payload": payload}).encode("utf-8"),
        headers=headers,
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=45) as resp:
        data = json.loads(resp.read().decode("utf-8"))
        if not data.get("ok"):
            raise RuntimeError(data.get("message") or f"Gateway action {action} failed")
        return data.get("data", {})


def resolve_env_token(env: str, allow_admin_login: bool = True) -> str:
    token = (
        os.environ.get(f"SEUNGJIN_{env.upper()}_SESSION_TOKEN")
        or os.environ.get("SEUNGJIN_SESSION_TOKEN")
        or keychain_get(f"local.seungjin.{env}.sync", "sync_token")
        or keychain_get(f"local.seungjin.{env}.sync", "session_token")
    )
    if token or not allow_admin_login:
        return token
    admin_id = os.environ.get("SEUNGJIN_ADMIN_ID") or keychain_get("local.seungjin.admin.sync", "account")
    admin_pw = os.environ.get("SEUNGJIN_ADMIN_PW") or keychain_get("local.seungjin.admin.sync", "password")
    if not admin_id or not admin_pw:
        return ""
    login_res = gateway_post(env, "login", {"accountId": admin_id, "password": admin_pw})
    return login_res.get("supabaseSessionToken", "")


def fetch_company_orders(company: str, file_path: str = "") -> tuple:
    if company == "jeonghun":
        acc = os.environ.get("JEONGHUN_ERP_ID") or keychain_get("local.jeonghun.erp.sync", "account")
        pw = os.environ.get("JEONGHUN_ERP_PW") or keychain_get("local.jeonghun.erp.sync", "password")
        if not acc or not pw:
            raise RuntimeError("정훈 ERP 계정이 macOS Keychain(local.jeonghun.erp.sync)에 없습니다.")
        return fetch_jeonghun_orders(acc, pw), "headless-http"
    if company == "kr":
        if file_path:
            raw_rows = load_tabular_file(Path(file_path))
            return normalize_kr_rows(raw_rows), "mac-lzxp"
        raw_rows = fetch_kr_direct_rows()
        return normalize_kr_rows(raw_rows), "headless-tds"
    if company == "jangup":
        if file_path:
            raw_rows = load_tabular_file(Path(file_path))
            return normalize_jangup_rows(raw_rows), "mac-jangup"
        raw_rows = fetch_jangup_direct_rows()
        return normalize_jangup_rows(raw_rows), "headless-scktsrvr"
    raise ValueError(f"Unsupported company: {company}")


def sync_companies(companies: list, target_envs: list, file_path: str = "", dry_run: bool = False, mirror_prod: bool = False) -> dict:
    counts = {}
    errors = {}
    token_cache = {}

    def get_tok(env_name: str, allow_login: bool) -> str:
        if env_name not in token_cache:
            token_cache[env_name] = resolve_env_token(env_name, allow_admin_login=allow_login)
        return token_cache[env_name]

    for comp in companies:
        try:
            orders, source_mode = fetch_company_orders(comp, file_path=file_path if len(companies) == 1 else "")
            counts[comp] = len(orders)
            print(f"PARSED_COMPANY={comp} COUNT={len(orders)} MODE={source_mode}", flush=True)
            if dry_run:
                for row in orders[:3]:
                    print("  SAMPLE:", row["externalOrderNo"], row["orderDate"], row["dueDate"], row["productName"][:30], row["orderQuantity"])
                continue

            payload = {
                "companyCode": comp,
                "orders": orders,
                "replaceActive": True,
                "sourceMode": source_mode,
            }
            for env_name in target_envs:
                tok = get_tok(env_name, True)
                if not tok:
                    raise RuntimeError(f"Seungjin {env_name} sync token missing in Keychain.")
                res = gateway_post(env_name, "syncErpOrdersBatch", payload, token=tok)
                print(
                    f"SYNCED_OK=1 env={env_name} company={comp} "
                    f"fetched={res.get('fetchedCount')} deactivated={res.get('deactivatedCount')}",
                    flush=True,
                )
            if mirror_prod and "prod" not in target_envs:
                ptok = get_tok("prod", False)
                if ptok:
                    try:
                        pres = gateway_post("prod", "syncErpOrdersBatch", payload, token=ptok)
                        print(
                            f"MIRROR_PROD_OK=1 company={comp} "
                            f"fetched={pres.get('fetchedCount')} deactivated={pres.get('deactivatedCount')}",
                            flush=True,
                        )
                    except Exception as exc:
                        print(f"MIRROR_PROD_ERR company={comp}: {exc}", file=sys.stderr, flush=True)
        except Exception as exc:
            errors[comp] = str(exc)
            print(f"SYNC_ERR company={comp}: {exc}", file=sys.stderr, flush=True)

    return {"counts": counts, "errors": errors}


def run_daemon(target_envs: list, interval_sec: int, poll_sec: int) -> None:
    print(f"DAEMON_STARTED envs={target_envs} interval={interval_sec}s poll={poll_sec}s", flush=True)
    last_periodic = 0.0
    tokens = {env_name: resolve_env_token(env_name, allow_admin_login=False) for env_name in target_envs}
    active_envs = [e for e, t in tokens.items() if t]
    if not active_envs:
        sys.exit("No sync tokens found in macOS Keychain for daemon mode.")

    while True:
        now = time.monotonic()
        # 1) Periodic automatic sync of all 3 ERPs (no app needed)
        if now - last_periodic >= interval_sec:
            print(f"PERIODIC_SYNC_BEGIN at {datetime.datetime.now().isoformat(timespec='seconds')}", flush=True)
            sync_companies(["jeonghun", "kr", "jangup"], active_envs)
            last_periodic = time.monotonic()

        # 2) Poll for instant web-triggered sync requests ("전체 동기화" button)
        for env_name in active_envs:
            try:
                res = gateway_post(env_name, "claimErpSyncRequest", {}, token=tokens[env_name])
                req = res.get("request")
                if not req:
                    continue
                req_id = req["requestId"]
                req_company = req.get("companyCode") or "all"
                comps = ["jeonghun", "kr", "jangup"] if req_company == "all" else [req_company]
                print(f"WEB_SYNC_CLAIMED env={env_name} id={req_id} companies={comps}", flush=True)
                summary = sync_companies(comps, active_envs)
                has_fatal = len(summary["counts"]) == 0 and len(summary["errors"]) > 0
                gateway_post(
                    env_name,
                    "completeErpSyncRequest",
                    {
                        "requestId": req_id,
                        "status": "error" if has_fatal else "done",
                        "summary": summary,
                        "errorMessage": "; ".join(f"{k}: {v}" for k, v in summary["errors"].items()),
                    },
                    token=tokens[env_name],
                )
                last_periodic = time.monotonic()
                print(f"WEB_SYNC_COMPLETED env={env_name} id={req_id} counts={summary['counts']}", flush=True)
            except Exception as exc:
                # Transient network/sleep errors should never crash the background agent
                print(f"DAEMON_POLL_WARN env={env_name}: {exc}", file=sys.stderr, flush=True)

        time.sleep(max(1, poll_sec))


def main():
    parser = argparse.ArgumentParser(description="Headless read-only ERP sync for Seungjin 수주현황")
    parser.add_argument("--env", choices=["dev", "prod", "all"], default="dev")
    parser.add_argument("--company", choices=["all", "jeonghun", "kr", "jangup"], default="all")
    parser.add_argument("--file", help="Optional snapshot file fallback (for kr/jangup)")
    parser.add_argument("--dry-run", action="store_true", help="Fetch and print summary without uploading")
    parser.add_argument("--no-mirror", action="store_true", help="When --env dev, do not auto-mirror to prod")
    parser.add_argument("--daemon", action="store_true", help="Run continuously: periodic auto-sync + instant web button listener")
    parser.add_argument("--interval", type=int, default=300, help="Periodic auto-sync interval in seconds (default 300 = 5m)")
    parser.add_argument("--poll", type=int, default=3, help="Web sync-request poll interval in seconds (default 3s)")
    parser.add_argument("--save-jeonghun-keychain", action="store_true", help="Save Jeong-Hun ID/PW from stdin lines to Keychain")
    parser.add_argument("--init-sync-token", action="store_true", help="Generate scoped sync token into Keychain and print ONLY its SHA-256 hash")
    args = parser.parse_args()

    if args.init_sync_token:
        if args.env == "all":
            sys.exit("--init-sync-token requires --env dev or --env prod")
        import secrets
        tok = "erp_sync_" + secrets.token_hex(32)
        try:
            keychain_set(f"local.seungjin.{args.env}.sync", "sync_token", tok)
        except RuntimeError as exc:
            sys.exit(str(exc))
        print("SYNC_TOKEN_SHA256=" + hashlib.sha256(tok.encode("utf-8")).hexdigest())
        return

    if args.save_jeonghun_keychain:
        lines = sys.stdin.read().splitlines()
        if len(lines) < 2 or not lines[0].strip() or not lines[1].strip():
            sys.exit("Expected 2 lines on stdin: account and password")
        try:
            keychain_set("local.jeonghun.erp.sync", "account", lines[0].strip())
            keychain_set("local.jeonghun.erp.sync", "password", lines[1].strip())
        except RuntimeError as exc:
            sys.exit(str(exc))
        print("JEONGHUN_KEYCHAIN_SAVED=1")
        return

    target_envs = ["dev", "prod"] if args.env == "all" else [args.env]
    if args.daemon:
        run_daemon(target_envs, args.interval, args.poll)
        return

    companies = ["jeonghun", "kr", "jangup"] if args.company == "all" else [args.company]
    summary = sync_companies(
        companies,
        target_envs,
        file_path=args.file or "",
        dry_run=args.dry_run,
        mirror_prod=(args.env == "dev" and not args.no_mirror),
    )
    if summary["errors"] and not summary["counts"]:
        sys.exit(1)


if __name__ == "__main__":
    main()
