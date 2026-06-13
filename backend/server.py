# -*- coding: utf-8 -*-
from __future__ import annotations

import datetime as dt
import json
import os
import sys
import traceback
import urllib.parse
from dataclasses import asdict
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any


ROOT = Path(__file__).resolve().parents[1]
DIST_DIR = ROOT / "dist"
DEFAULT_DESKTOP_TOOL_DIR = Path(os.environ.get("CONTRACT_TOOL_DIR", r"D:\codex application\合同自动生成工具"))
if str(DEFAULT_DESKTOP_TOOL_DIR) not in sys.path:
    sys.path.insert(0, str(DEFAULT_DESKTOP_TOOL_DIR))

from contract_tool import (  # type: ignore  # noqa: E402
    CONTRACT_HISTORY_PATH,
    CUSTOMER_PROFILE_PATH,
    DEFAULT_CUSTOMER_ROOT,
    DEFAULT_PRICE_DB,
    DEFAULT_TEMPLATE,
    CustomerInfo,
    DetailRow,
    aggregate_rows,
    asdict as contract_asdict,
    combine_product_color,
    generate_contract,
    load_fabric_database,
    money_upper,
    parse_customer_text,
    parse_fragment_rows,
    read_template_defaults,
    sanitize_filename,
    search_fabric_records,
    short_company_name,
    split_product_color,
)


HOST = "127.0.0.1"
PORT = int(os.environ.get("CONTRACT_WEB_PORT", "8787"))
FABRIC_RECORDS = load_fabric_database(DEFAULT_PRICE_DB)


def default_contract_no() -> str:
    today = dt.date.today()
    return f"RS-{today.strftime('%y%m%d')}001"


def default_sign_date() -> str:
    today = dt.date.today()
    return f"{today.year}年{today.month}月{today.day}日"


def read_json(path: Path, fallback: Any) -> Any:
    try:
        if path.exists():
            return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return fallback
    return fallback


def write_json(path: Path, value: Any) -> None:
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2), encoding="utf-8")


def row_to_payload(row: DetailRow) -> dict[str, Any]:
    fabric_no, color = split_product_color(row.product_no)
    return {
        "fabric_no": fabric_no,
        "color": color,
        "composition": row.composition,
        "width_cm": row.width_cm,
        "weight_gsm": row.weight_gsm,
        "unit_price": row.unit_price,
        "qty_kg": row.qty_kg,
        "amount": row.amount,
        "delivery_date": row.delivery_date,
        "remark": row.remark,
    }


def row_from_payload(payload: dict[str, Any]) -> DetailRow:
    unit_price = float(payload.get("unit_price") or 0)
    qty_kg = float(payload.get("qty_kg") or 0)
    amount = float(payload.get("amount") or round(unit_price * qty_kg, 1))
    return DetailRow(
        product_no=combine_product_color(str(payload.get("fabric_no") or ""), str(payload.get("color") or "")),
        composition=str(payload.get("composition") or ""),
        width_cm=str(payload.get("width_cm") or ""),
        weight_gsm=str(payload.get("weight_gsm") or ""),
        unit_price=round(unit_price, 2),
        qty_kg=round(qty_kg, 1),
        amount=round(amount, 1),
        delivery_date=str(payload.get("delivery_date") or ""),
        remark=str(payload.get("remark") or ""),
    )


def customer_from_payload(payload: dict[str, Any]) -> CustomerInfo:
    return CustomerInfo(
        name=str(payload.get("name") or ""),
        tax_id=str(payload.get("tax_id") or ""),
        address=str(payload.get("address") or ""),
        phone=str(payload.get("phone") or ""),
        bank=str(payload.get("bank") or ""),
        account=str(payload.get("account") or ""),
    )


def json_response(handler: BaseHTTPRequestHandler, payload: Any, status: int = 200) -> None:
    body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    handler.send_response(status)
    handler.send_header("Content-Type", "application/json; charset=utf-8")
    handler.send_header("Content-Length", str(len(body)))
    handler.send_header("Access-Control-Allow-Origin", "*")
    handler.send_header("Access-Control-Allow-Headers", "Content-Type")
    handler.send_header("Access-Control-Allow-Methods", "GET,POST,OPTIONS")
    handler.end_headers()
    handler.wfile.write(body)


def text_response(handler: BaseHTTPRequestHandler, text: str, status: int = 200, content_type: str = "text/plain; charset=utf-8") -> None:
    body = text.encode("utf-8")
    handler.send_response(status)
    handler.send_header("Content-Type", content_type)
    handler.send_header("Content-Length", str(len(body)))
    handler.send_header("Access-Control-Allow-Origin", "*")
    handler.end_headers()
    handler.wfile.write(body)


class ContractWebHandler(BaseHTTPRequestHandler):
    server_version = "ContractWeb/0.1"

    def log_message(self, fmt: str, *args: Any) -> None:
        print(f"[{dt.datetime.now().strftime('%H:%M:%S')}] {fmt % args}")

    def do_OPTIONS(self) -> None:
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Allow-Methods", "GET,POST,OPTIONS")
        self.end_headers()

    def do_GET(self) -> None:
        try:
            parsed = urllib.parse.urlparse(self.path)
            path = parsed.path
            query = urllib.parse.parse_qs(parsed.query)
            if path == "/api/health":
                return json_response(self, {"ok": True, "records": len(FABRIC_RECORDS), "toolDir": str(DEFAULT_DESKTOP_TOOL_DIR)})
            if path == "/api/defaults":
                return json_response(
                    self,
                    {
                        "contractNo": default_contract_no(),
                        "signDate": default_sign_date(),
                        "signPlace": "佛山",
                        "templatePath": str(DEFAULT_TEMPLATE),
                        "outputRoot": str(DEFAULT_CUSTOMER_ROOT),
                        "fabricCount": len(FABRIC_RECORDS),
                        "profiles": read_json(CUSTOMER_PROFILE_PATH, []),
                        "history": read_json(CONTRACT_HISTORY_PATH, []),
                    },
                )
            if path == "/api/fabric/search":
                q = query.get("q", [""])[0]
                color = query.get("color", [""])[0]
                matches = search_fabric_records(FABRIC_RECORDS, q, color, limit=60)
                return json_response(self, [contract_asdict(item) for item in matches])
            if path == "/api/download":
                requested = Path(query.get("path", [""])[0])
                if not requested.exists():
                    return json_response(self, {"error": "文件不存在。"}, 404)
                body = requested.read_bytes()
                self.send_response(200)
                self.send_header("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
                self.send_header("Content-Length", str(len(body)))
                filename = urllib.parse.quote(requested.name)
                self.send_header("Content-Disposition", f"attachment; filename*=UTF-8''{filename}")
                self.send_header("Access-Control-Allow-Origin", "*")
                self.end_headers()
                self.wfile.write(body)
                return
            return self.serve_static(path)
        except Exception as exc:
            traceback.print_exc()
            return json_response(self, {"error": str(exc)}, 500)

    def do_POST(self) -> None:
        try:
            length = int(self.headers.get("Content-Length", "0"))
            body = self.rfile.read(length).decode("utf-8") if length else "{}"
            payload = json.loads(body or "{}")
            parsed = urllib.parse.urlparse(self.path)
            path = parsed.path
            if path == "/api/parse-chat":
                rows, warnings, _matches = parse_fragment_rows(
                    str(payload.get("text") or ""),
                    FABRIC_RECORDS,
                    str(payload.get("priceColumn") or "默认净布KG价"),
                )
                return json_response(self, {"rows": [row_to_payload(row) for row in aggregate_rows(rows)], "warnings": warnings})
            if path == "/api/parse-customer":
                info = parse_customer_text(str(payload.get("text") or ""))
                return json_response(self, {"customer": contract_asdict(info)})
            if path == "/api/summary":
                rows = [row_from_payload(item) for item in payload.get("rows", [])]
                total = round(sum(row.amount for row in rows), 2)
                return json_response(self, {"total": total, "upper": money_upper(total)})
            if path == "/api/profiles/save":
                customer = customer_from_payload(payload.get("customer") or {})
                if not customer.name:
                    return json_response(self, {"error": "客户名称不能为空。"}, 400)
                profiles = read_json(CUSTOMER_PROFILE_PATH, [])
                data = contract_asdict(customer)
                data["updated_at"] = dt.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
                profiles = [item for item in profiles if item.get("name") != customer.name]
                profiles.insert(0, data)
                write_json(CUSTOMER_PROFILE_PATH, profiles)
                return json_response(self, {"profiles": profiles})
            if path == "/api/generate":
                customer = customer_from_payload(payload.get("customer") or {})
                rows = [row_from_payload(item) for item in payload.get("rows", [])]
                if not customer.name:
                    return json_response(self, {"error": "请先填写客户名称。"}, 400)
                if not rows:
                    return json_response(self, {"error": "请先添加合同明细。"}, 400)
                for row in rows:
                    if row.amount <= 0 and row.qty_kg and row.unit_price:
                        row.amount = round(row.qty_kg * row.unit_price, 1)
                output_root = Path(str(payload.get("outputRoot") or DEFAULT_CUSTOMER_ROOT))
                output_dir = output_root / short_company_name(customer.name)
                output_path, uppercase = generate_contract(
                    template_path=str(payload.get("templatePath") or DEFAULT_TEMPLATE),
                    output_dir=output_dir,
                    customer=customer,
                    rows=rows,
                    contract_no=str(payload.get("contractNo") or default_contract_no()),
                    sign_date_text=str(payload.get("signDate") or default_sign_date()),
                    sign_place=str(payload.get("signPlace") or "佛山"),
                    filename=payload.get("filename") or None,
                )
                total = round(sum(row.amount for row in rows), 2)
                history = read_json(CONTRACT_HISTORY_PATH, [])
                history.insert(
                    0,
                    {
                        "time": dt.datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
                        "customer": customer.name,
                        "contract_no": str(payload.get("contractNo") or default_contract_no()),
                        "total": str(total),
                        "path": str(output_path),
                    },
                )
                write_json(CONTRACT_HISTORY_PATH, history[:80])
                try:
                    os.startfile(output_path)
                except OSError:
                    pass
                download = f"/api/download?path={urllib.parse.quote(str(output_path))}"
                return json_response(self, {"path": str(output_path), "downloadUrl": download, "uppercase": uppercase, "total": total})
            return json_response(self, {"error": "未知 API。"}, 404)
        except Exception as exc:
            traceback.print_exc()
            return json_response(self, {"error": str(exc)}, 500)

    def serve_static(self, url_path: str) -> None:
        if not DIST_DIR.exists():
            return text_response(
                self,
                "前端尚未构建。开发模式请运行：cmd /c npm run dev，然后打开 http://127.0.0.1:5173",
                200,
            )
        rel = url_path.lstrip("/") or "index.html"
        path = (DIST_DIR / rel).resolve()
        if not str(path).startswith(str(DIST_DIR.resolve())) or not path.exists():
            path = DIST_DIR / "index.html"
        content_type = "text/html; charset=utf-8"
        if path.suffix == ".js":
            content_type = "application/javascript; charset=utf-8"
        elif path.suffix == ".css":
            content_type = "text/css; charset=utf-8"
        body = path.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


def main() -> None:
    print(f"Sales Contract Web API running at http://{HOST}:{PORT}")
    print(f"Desktop tool dir: {DEFAULT_DESKTOP_TOOL_DIR}")
    ThreadingHTTPServer((HOST, PORT), ContractWebHandler).serve_forever()


if __name__ == "__main__":
    main()
