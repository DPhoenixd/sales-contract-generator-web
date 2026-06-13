# -*- coding: utf-8 -*-
from __future__ import annotations

import datetime as dt
import base64
import json
import os
import sys
import tempfile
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
    parse_order_image_rows,
    record_quantification,
    recognition_record_price,
    read_template_defaults,
    run_ocr_best_effort,
    sanitize_filename,
    search_fabric_records,
    search_fabric_records_smart_color,
    short_company_name,
    split_product_color,
    YARD_PER_METER,
)


HOST = "127.0.0.1"
PORT = int(os.environ.get("CONTRACT_WEB_PORT", "8787"))
WEB_SETTINGS_PATH = ROOT / "web_settings.json"


def default_web_settings() -> dict[str, Any]:
    return {
        "templatePath": str(DEFAULT_TEMPLATE),
        "outputRoot": str(DEFAULT_CUSTOMER_ROOT),
        "priceDbPath": str(DEFAULT_PRICE_DB),
        "preferredPriceColumn": "默认净布KG价",
    }


def load_web_settings() -> dict[str, Any]:
    settings = default_web_settings()
    saved = read_json(WEB_SETTINGS_PATH, {})
    if isinstance(saved, dict):
        settings.update({key: value for key, value in saved.items() if value is not None})
    return settings


WEB_SETTINGS: dict[str, Any] = {}
FABRIC_RECORDS: list[Any] = []


def reload_fabric_records(path: str | Path | None = None) -> int:
    global FABRIC_RECORDS
    db_path = path or load_web_settings()["priceDbPath"]
    FABRIC_RECORDS = load_fabric_database(db_path)
    return len(FABRIC_RECORDS)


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


WEB_SETTINGS = load_web_settings()
FABRIC_RECORDS = load_fabric_database(WEB_SETTINGS["priceDbPath"])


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


def record_to_payload(record: Any) -> dict[str, Any]:
    data = contract_asdict(record)
    data["unit_price"] = recognition_record_price(record, data.get("color") or "", load_web_settings()["preferredPriceColumn"])
    data["quantification_value"] = record_quantification(record) or 0
    return data


def save_base64_upload(filename: str, data: str) -> Path:
    if "," in data and data.strip().startswith("data:"):
        data = data.split(",", 1)[1]
    suffix = Path(filename or "upload.png").suffix or ".png"
    temp_dir = Path(tempfile.mkdtemp(prefix="contract_web_upload_"))
    path = temp_dir / sanitize_filename(f"upload{suffix}")
    path.write_bytes(base64.b64decode(data))
    return path


def convert_units(payload: dict[str, Any]) -> dict[str, Any]:
    fabric_no = str(payload.get("fabricNo") or "")
    color = str(payload.get("color") or "")
    matches = search_fabric_records_smart_color(FABRIC_RECORDS, fabric_no, color, limit=1) if fabric_no else []
    if not matches and fabric_no:
        matches = search_fabric_records(FABRIC_RECORDS, fabric_no, "", limit=1)
    record = matches[0] if matches else None
    quantification = float(payload.get("quantification") or 0) or (record_quantification(record) or 0)
    kg_price = float(payload.get("kgPrice") or 0) or (recognition_record_price(record, color, load_web_settings()["preferredPriceColumn"]) if record else 0)
    piece_weight = float(payload.get("pieceWeight") or 0)
    amount = float(payload.get("amount") or 0)
    unit = str(payload.get("unit") or "kg")
    if quantification <= 0:
        raise ValueError("请先填写量化值，或输入能匹配数据库的面料编号。")
    if unit == "meter":
        kg = amount / quantification
    elif unit == "yard":
        kg = (amount / YARD_PER_METER) / quantification
    elif unit == "pieces":
        if piece_weight <= 0:
            raise ValueError("用条数换算时，请填写参考条重。")
        kg = amount * piece_weight
    else:
        kg = amount
    meter = kg * quantification
    yard = meter * YARD_PER_METER
    pieces = kg / piece_weight if piece_weight > 0 else 0
    meter_price = kg_price / quantification if kg_price else 0
    yard_price = meter_price / YARD_PER_METER if meter_price else 0
    return {
        "kg": round(kg, 3),
        "meter": round(meter, 3),
        "yard": round(yard, 3),
        "pieces": round(pieces, 3) if pieces else 0,
        "kgPrice": round(kg_price, 3),
        "meterPrice": round(meter_price, 3),
        "yardPrice": round(yard_price, 3),
        "quantification": round(quantification, 3),
        "matchedRecord": record_to_payload(record) if record else None,
    }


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
            if path == "/api/settings":
                settings = load_web_settings()
                settings["fabricCount"] = len(FABRIC_RECORDS)
                return json_response(self, settings)
            if path == "/api/defaults":
                settings = load_web_settings()
                return json_response(
                    self,
                    {
                        "contractNo": default_contract_no(),
                        "signDate": default_sign_date(),
                        "signPlace": "佛山",
                        "templatePath": settings["templatePath"],
                        "outputRoot": settings["outputRoot"],
                        "priceDbPath": settings["priceDbPath"],
                        "preferredPriceColumn": settings["preferredPriceColumn"],
                        "fabricCount": len(FABRIC_RECORDS),
                        "profiles": read_json(CUSTOMER_PROFILE_PATH, []),
                        "history": read_json(CONTRACT_HISTORY_PATH, []),
                    },
                )
            if path == "/api/fabric/search":
                q = query.get("q", [""])[0]
                color = query.get("color", [""])[0]
                matches = search_fabric_records(FABRIC_RECORDS, q, color, limit=60)
                return json_response(self, [record_to_payload(item) for item in matches])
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
                    str(payload.get("priceColumn") or load_web_settings()["preferredPriceColumn"]),
                )
                return json_response(self, {"rows": [row_to_payload(row) for row in aggregate_rows(rows)], "warnings": warnings})
            if path == "/api/parse-customer":
                info = parse_customer_text(str(payload.get("text") or ""))
                return json_response(self, {"customer": contract_asdict(info)})
            if path == "/api/ocr":
                upload_path = save_base64_upload(str(payload.get("filename") or "upload.png"), str(payload.get("data") or ""))
                try:
                    text, diagnostics = run_ocr_best_effort(upload_path)
                    kind = str(payload.get("kind") or "order")
                    if kind == "customer":
                        info = parse_customer_text(text)
                        return json_response(self, {"rawText": text, "diagnostics": diagnostics, "customer": contract_asdict(info), "warnings": []})
                    defaults = read_template_defaults(load_web_settings()["templatePath"])
                    image_rows = parse_order_image_rows(upload_path, defaults)
                    rows, warnings, _matches = parse_fragment_rows(text, FABRIC_RECORDS, load_web_settings()["preferredPriceColumn"])
                    combined = image_rows or rows
                    return json_response(
                        self,
                        {
                            "rawText": text,
                            "diagnostics": diagnostics,
                            "rows": [row_to_payload(row) for row in aggregate_rows(combined)],
                            "warnings": warnings,
                        },
                    )
                finally:
                    try:
                        upload_path.unlink()
                        upload_path.parent.rmdir()
                    except OSError:
                        pass
            if path == "/api/summary":
                rows = [row_from_payload(item) for item in payload.get("rows", [])]
                total = round(sum(row.amount for row in rows), 2)
                return json_response(self, {"total": total, "upper": money_upper(total)})
            if path == "/api/convert":
                return json_response(self, convert_units(payload))
            if path == "/api/settings":
                settings = load_web_settings()
                for key in ("templatePath", "outputRoot", "priceDbPath", "preferredPriceColumn"):
                    if key in payload:
                        settings[key] = str(payload.get(key) or "")
                write_json(WEB_SETTINGS_PATH, settings)
                reload_count = reload_fabric_records(settings["priceDbPath"])
                settings["fabricCount"] = reload_count
                return json_response(self, settings)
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
            if path == "/api/profiles/delete":
                name = str(payload.get("name") or "")
                profiles = read_json(CUSTOMER_PROFILE_PATH, [])
                profiles = [item for item in profiles if item.get("name") != name]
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
                settings = load_web_settings()
                output_root = Path(str(payload.get("outputRoot") or settings["outputRoot"]))
                output_dir = output_root / short_company_name(customer.name)
                output_path, uppercase = generate_contract(
                    template_path=str(payload.get("templatePath") or settings["templatePath"]),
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
