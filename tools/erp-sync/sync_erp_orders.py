#!/usr/bin/env python3
"""
Unified read-only Mac ERP sync tool for Seungjin Inventory System (수주현황).
Supports:
  - jeonghun: HTTP session login to http://coerp.jeong-hun.co.kr/ -> /list.do?fid=PODA + JPEG thumbnails
  - kr:       Reads JSON/CSV snapshot exported by LZXP Viewer (PO_PoToInPrd_SCM_KRP)
  - jangup:   Reads CSV/XLS-HTML/JSON exported from JangUp Viewer (찾기[10004]-입고접수등록 / tv발주상세)

Credentials are read from macOS Keychain (never stored in git or plaintext files).
"""

import argparse
import base64
import csv
import html
import http.cookiejar
import json
import os
import re
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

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
    # Matches YYYY-MM-DD, YYYY.MM.DD, YYYY. M. D., YYYY/M/D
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

    # Fetch compact thumbnails as base64 data URIs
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
            if not buf:
                buf = ln
            else:
                buf = buf + " " + ln.strip()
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
        prod_name = pick_first(r, ["품명", "제품명"])
        if not order_no and not prod_name:
            continue
        key = f"{po_key}_{detail_key}" if (po_key and detail_key) else (po_key or f"row_{idx}")
        order_qty = parse_qty(pick_first(r, ["발주수량", "수량"]))
        deliv_qty = parse_qty(pick_first(r, ["입고량", "납품수량"]))
        rem_raw = pick_first(r, ["잔량", "가능수량", "미납수량"])
        rem_qty = parse_qty(rem_raw) if rem_raw != "" else max(0, order_qty - deliv_qty)
        part_parts = [
            pick_first(r, ["완제품명", "제품명"]),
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


def main():
    parser = argparse.ArgumentParser(description="Sync external ERP orders (read-only) to Seungjin 수주현황")
    parser.add_argument("--env", choices=["dev", "prod", "all"], default="dev")
    parser.add_argument("--company", choices=["jeonghun", "kr", "jangup"], required=True)
    parser.add_argument("--file", help="Path to exported snapshot file (for kr/jangup)")
    parser.add_argument("--dry-run", action="store_true", help="Fetch and print summary without uploading")
    parser.add_argument("--no-mirror", action="store_true", help="When --env dev, do not auto-mirror to prod")
    parser.add_argument("--save-jeonghun-keychain", action="store_true", help="Save Jeong-Hun ID/PW from stdin lines to Keychain")
    parser.add_argument("--init-sync-token", action="store_true", help="Generate scoped sync token into Keychain and print ONLY its SHA-256 hash")
    args = parser.parse_args()

    if args.init_sync_token:
        if args.env == "all":
            sys.exit("--init-sync-token requires --env dev or --env prod")
        import hashlib, secrets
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

    if args.company == "jeonghun":
        acc = os.environ.get("JEONGHUN_ERP_ID") or keychain_get("local.jeonghun.erp.sync", "account")
        pw = os.environ.get("JEONGHUN_ERP_PW") or keychain_get("local.jeonghun.erp.sync", "password")
        if not acc or not pw:
            sys.exit("Jeong-Hun credentials not found in macOS Keychain (local.jeonghun.erp.sync).")
        orders = fetch_jeonghun_orders(acc, pw)
        source_mode = "mac-http"
    elif args.company == "kr":
        if not args.file:
            candidates = [
                Path.home() / "Library/Application Support/LZXP-ReadOnly-0.2.5/orders-snapshot.json",
                Path.home() / "Library/Application Support/LZXP-Viewer/orders-snapshot.json",
            ]
            chosen = next((p for p in candidates if p.exists()), candidates[0])
            args.file = str(chosen)
        raw_rows = load_tabular_file(Path(args.file))
        orders = normalize_kr_rows(raw_rows)
        source_mode = "mac-lzxp"
    else:
        if not args.file:
            default_jangup = Path.home() / "Library/Application Support/JangUp-Viewer-1.0/ERP/jangup-orders.tsv"
            if default_jangup.exists():
                args.file = str(default_jangup)
            else:
                sys.exit("Please pass --file <exported_xls_or_csv_or_json> for jangup.")
        raw_rows = load_tabular_file(Path(args.file))
        orders = normalize_jangup_rows(raw_rows)
        source_mode = "mac-jangup"

    print(f"PARSED_COMPANY={args.company} COUNT={len(orders)}")
    if args.dry_run:
        for row in orders[:5]:
            print("  SAMPLE:", row["externalOrderNo"], row["orderDate"], row["dueDate"], row["productName"][:30], row["orderQuantity"])
        return

    target_envs = ["dev", "prod"] if args.env == "all" else [args.env]
    payload = {
        "companyCode": args.company,
        "orders": orders,
        "replaceActive": True,
        "sourceMode": source_mode,
    }
    for env_name in target_envs:
        token = resolve_env_token(env_name, allow_admin_login=True)
        if not token:
            sys.exit(f"Seungjin {env_name} sync/session token required in Keychain/env.")
        result = gateway_post(env_name, "syncErpOrdersBatch", payload, token=token)
        print(
            f"SYNCED_OK=1 env={env_name} company={args.company} "
            f"fetched={result.get('fetchedCount')} deactivated={result.get('deactivatedCount')}"
        )

    if args.env == "dev" and not args.no_mirror:
        prod_token = resolve_env_token("prod", allow_admin_login=False)
        if prod_token:
            try:
                prod_res = gateway_post("prod", "syncErpOrdersBatch", payload, token=prod_token)
                print(
                    f"MIRROR_PROD_OK=1 company={args.company} "
                    f"fetched={prod_res.get('fetchedCount')} deactivated={prod_res.get('deactivatedCount')}"
                )
            except Exception as exc:
                print(f"MIRROR_PROD_ERR={exc}", file=sys.stderr)


if __name__ == "__main__":
    main()
