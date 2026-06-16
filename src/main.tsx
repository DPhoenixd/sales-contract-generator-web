import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Archive,
  Calculator,
  CheckCircle2,
  Database,
  FileImage,
  FileSpreadsheet,
  FolderCog,
  History,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  Trash2,
  UserRound,
} from "lucide-react";
import "./styles.css";

const API_BASE = import.meta.env.VITE_API_BASE || "http://127.0.0.1:8787";

type TabKey = "generate" | "ocr" | "customers" | "converter" | "settings" | "history";

type DetailRow = {
  fabric_no: string;
  color: string;
  composition: string;
  width_cm: string;
  weight_gsm: string;
  unit_price: number;
  qty_kg: number;
  amount: number;
  delivery_date: string;
  remark: string;
};

type Customer = {
  name: string;
  tax_id: string;
  address: string;
  phone: string;
  bank: string;
  account: string;
};

type FabricRecord = {
  fabric_no: string;
  fabric_name: string;
  color: string;
  composition: string;
  width: string;
  weight: string;
  net_price: string;
  default_net_kg_price: string;
  quantification: string;
  unit_price?: number;
  quantification_value?: number;
};

type HistoryItem = {
  time: string;
  customer: string;
  contract_no: string;
  total: string;
  path: string;
};

type WebSettings = {
  templatePath: string;
  outputRoot: string;
  priceDbPath: string;
  preferredPriceColumn: string;
  fabricCount?: number;
};

const emptyCustomer: Customer = { name: "", tax_id: "", address: "", phone: "", bank: "", account: "" };
const emptyRow: DetailRow = {
  fabric_no: "",
  color: "",
  composition: "",
  width_cm: "",
  weight_gsm: "",
  unit_price: 0,
  qty_kg: 0,
  amount: 0,
  delivery_date: "",
  remark: "",
};

const demoRecords: FabricRecord[] = [
  {
    fabric_no: "6359",
    fabric_name: "极品奥地利兰精天丝",
    color: "5#,13#,21#,25#,27#蓝色",
    composition: "93.5%莱赛尔 6.5%氨纶",
    width: "170",
    weight: "190",
    net_price: "98.6",
    default_net_kg_price: "98.6",
    quantification: "3.1米/公斤",
    unit_price: 98.6,
    quantification_value: 3.1,
  },
  {
    fabric_no: "6228",
    fabric_name: "天丝棉",
    color: "23#玫瑰粉,25#酱紫,27#天蓝",
    composition: "17%粘纤 37.6%棉 28.3%腈纶",
    width: "175",
    weight: "260",
    net_price: "61.3",
    default_net_kg_price: "61.3",
    quantification: "2.6米/公斤",
    unit_price: 61.3,
    quantification_value: 2.6,
  },
];

const demoProfiles: Customer[] = [
  {
    name: "浙江艺纺纺织品有限公司",
    tax_id: "913304816661977198",
    address: "浙江省嘉兴市海宁市周王庙镇桑梓南路16号",
    phone: "0573-87939510",
    bank: "中国银行海宁支行",
    account: "364958338141",
  },
  {
    name: "浙江绮贝智能家居用品有限公司",
    tax_id: "91330521MAC7X1TE7A",
    address: "浙江省湖州市德清县乾元镇华宝街288号",
    phone: "13588449033",
    bank: "德清农村商业银行乾元支行",
    account: "201000327594857",
  },
];

const demoHistory: HistoryItem[] = [
  { time: "2026-06-13 10:18:00", customer: "浙江艺纺纺织品有限公司", contract_no: "RS-DEMO001", total: "220436.8", path: "在线演示模式不会写入真实文件" },
];

const demoOcrText = "@张腾 #25号酱紫色 1872公斤 #27 蓝色320公斤 @张腾";

function todayContractNo() {
  const now = new Date();
  const yy = String(now.getFullYear()).slice(2);
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  return `RS-${yy}${mm}${dd}001`;
}

function todayChineseDate() {
  const now = new Date();
  return `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日`;
}

function parseNumber(value: string) {
  const n = Number(String(value || "").replace(/[^\d.]/g, ""));
  return Number.isFinite(n) ? n : 0;
}

function demoFindRecord(fabricNo: string, color = "") {
  const exact = demoRecords.find((item) => item.fabric_no === fabricNo && (!color || item.color.includes(color.replace("色", ""))));
  return exact || demoRecords.find((item) => item.fabric_no === fabricNo) || demoRecords[0];
}

function normalizeDemoText(text: string) {
  return (text || "")
    .replace(/[０-９]/g, (char) => String.fromCharCode(char.charCodeAt(0) - 0xfee0))
    .replace(/[，、；]/g, ",")
    .replace(/[：]/g, ":")
    .replace(/[＃]/g, "#")
    .replace(/[×]/g, "x");
}

function extractDemoFabric(text: string) {
  const normalized = normalizeDemoText(text);
  const compact = normalized.replace(/\s+/g, "");
  const labeled = compact.match(/(?:面料编号|编号|款号|货号|品号)[:：-]*([A-Za-z]?\d{3,5}[A-Za-z]?)/i)?.[1];
  if (labeled) return labeled.toUpperCase();
  const fabricPattern =
    /(^|[^#A-Za-z0-9])([A-Za-z]?\d{3,5}[A-Za-z]?)(?![A-Za-z0-9])(?!\s*(?:公斤|千克|KG|kg|kgs|米|m|M|码|yard|yards|年|月|日|天|号))/gi;
  for (const match of normalized.matchAll(fabricPattern)) {
    const candidate = match[2];
    const n = Number(candidate.replace(/[^\d]/g, ""));
    if (n >= 1000 && n <= 99999) return candidate.toUpperCase();
  }
  return "6359";
}

function demoColor(number: string, suffix = "") {
  const cleanSuffix = suffix.replace(/[号#\s]/g, "").replace(/色$/, "");
  return `${number}#${cleanSuffix}`;
}

function demoRowFromItem(fabric: string, color: string, amount: number, unit: string, note = "在线演示识别"): DetailRow {
  const record = demoFindRecord(fabric, color);
  const quantification = record.quantification_value || 1;
  const unitPrice = Number(record.unit_price || record.default_net_kg_price || record.net_price || 0);
  const normalizedUnit = unit.toLowerCase();
  const qty = /^(米|m|meter|meters)$/.test(normalizedUnit)
    ? amount / quantification
    : /^(码|yard|yards)$/.test(normalizedUnit)
      ? amount / 1.0936132983377078 / quantification
      : amount;
  return {
    fabric_no: fabric,
    color,
    composition: record.composition,
    width_cm: record.width,
    weight_gsm: record.weight,
    unit_price: unitPrice,
    qty_kg: Math.round(qty * 10) / 10,
    amount: Math.round(qty * unitPrice * 10) / 10,
    delivery_date: "",
    remark: /米|m|meter|码|yard/i.test(unit) ? `${note}；已按量化换算KG` : note,
  };
}

function demoParseChatText(text: string): { rows: DetailRow[]; warnings: string[] } {
  const normalized = normalizeDemoText(text);
  const fabric = extractDemoFabric(normalized);
  const kgUnit = "(?:公斤|千克|KG|KGS|kg|kgs)";
  const anyUnit = "(?:公斤|千克|KG|KGS|kg|kgs|米|meter|meters|m|M|码|yard|yards|YARD|YARDS)";
  const colorToken = "(?:#\\s*(\\d{1,3})\\s*(?:号)?|(\\d{1,3})\\s*#|(\\d{1,3})\\s*号)\\s*([\\u4e00-\\u9fa5]{0,6}?)";
  const prefix = `(?:^|[\\s,;，、；@])(?:${fabric}\\s*)?`;
  const rows: DetailRow[] = [];
  const warnings: string[] = ["在线演示模式：识别结果来自浏览器内置规则，请以正式本地版生成为准。"];
  const occupied: Array<[number, number]> = [];

  const formulaPattern = new RegExp(
    `${prefix}${colorToken}[\\s\\-_—–,:：]*\\d+(?:\\.\\d+)?\\s*${kgUnit}\\s*(?:[*xX]|乘以)?\\s*\\d+(?:\\.\\d+)?\\s*[%％]\\s*(?:=|＝|等于|最终|实用|实际)?\\s*(\\d+(?:\\.\\d+)?)\\s*${kgUnit}`,
    "gi",
  );
  for (const match of normalized.matchAll(formulaPattern)) {
    const colorNo = match[1] || match[2] || match[3] || "";
    const color = demoColor(colorNo, match[4] || "");
    const finalKg = parseNumber(match[5] || "");
    if (!colorNo || !finalKg) continue;
    rows.push(demoRowFromItem(fabric, color, finalKg, "KG", "在线演示识别：按损耗公式取最终KG"));
    occupied.push([match.index || 0, (match.index || 0) + match[0].length]);
  }

  const itemPattern = new RegExp(`${prefix}${colorToken}\\s*(\\d+(?:\\.\\d+)?)\\s*(${anyUnit})(?![A-Za-z\\u4e00-\\u9fa5])`, "gi");
  for (const match of normalized.matchAll(itemPattern)) {
    const start = match.index || 0;
    const end = start + match[0].length;
    if (occupied.some(([a, b]) => start >= a && end <= b)) continue;
    const colorNo = match[1] || match[2] || match[3] || "";
    const color = demoColor(colorNo, match[4] || "");
    const amount = parseNumber(match[5] || "");
    const unit = match[6] || "KG";
    if (!colorNo || !amount) continue;
    rows.push(demoRowFromItem(fabric, color, amount, unit));
  }

  if (/(\d+)\s*天后/.test(normalized)) {
    warnings.push("识别到相对发货日期，在线演示模式只做提醒；正式版会按当天日期计算。");
  }
  return { rows, warnings };
}

function demoParseCustomerText(text: string): Customer {
  const joined = text.replace(/\s+/g, "");
  const company = joined.match(/([\u4e00-\u9fa5（）()]{4,40}(?:有限公司|有限责任公司|股份有限公司))/)?.[1] || "";
  const tax = joined.match(/9[0-9A-Z]{17}/)?.[0] || "";
  const phone = joined.match(/0\d{2,4}[-.]?\d{7,8}/)?.[0]?.replace(".", "-") || "";
  const bank = joined.match(/([\u4e00-\u9fa5]{2,20}银行[\u4e00-\u9fa5]{1,20}支行)/)?.[1] || "";
  const account = [...joined.matchAll(/\d{8,30}/g)].map((m) => m[0]).find((n) => n !== tax && !phone.replace("-", "").includes(n)) || "";
  const address = joined.match(/((?:浙江省|广东省|上海市|北京市|江苏省|山东省|福建省|安徽省|河南省|四川省|重庆市|天津市)[\u4e00-\u9fa5A-Za-z0-9#号弄路街镇村省市区县园栋幢室（）()、-]{8,90}?号)/)?.[1] || "";
  return { name: company, tax_id: tax, address, phone, bank, account };
}

function demoConvert(payload: { fabricNo: string; color: string; amount: string; unit: string; quantification: string; kgPrice: string; pieceWeight: string }) {
  const record = demoFindRecord(payload.fabricNo || "6359", payload.color);
  const quantification = Number(payload.quantification || record.quantification_value || 1);
  const kgPrice = Number(payload.kgPrice || record.unit_price || record.default_net_kg_price || 0);
  const amount = Number(payload.amount || 0);
  const pieceWeight = Number(payload.pieceWeight || 0);
  let kg = amount;
  if (payload.unit === "meter") kg = amount / quantification;
  if (payload.unit === "yard") kg = amount / 1.0936132983377078 / quantification;
  if (payload.unit === "pieces") kg = pieceWeight ? amount * pieceWeight : 0;
  const meter = kg * quantification;
  const yard = meter * 1.0936132983377078;
  return {
    kg: Math.round(kg * 1000) / 1000,
    meter: Math.round(meter * 1000) / 1000,
    yard: Math.round(yard * 1000) / 1000,
    pieces: pieceWeight ? Math.round((kg / pieceWeight) * 1000) / 1000 : 0,
    kgPrice,
    meterPrice: Math.round((kgPrice / quantification) * 1000) / 1000,
    yardPrice: Math.round((kgPrice / quantification / 1.0936132983377078) * 1000) / 1000,
    quantification,
    matchedRecord: record,
  };
}

const tabs: Array<{ key: TabKey; label: string; icon: React.ReactNode }> = [
  { key: "generate", label: "合同生成", icon: <FileSpreadsheet size={16} /> },
  { key: "ocr", label: "截图识别", icon: <FileImage size={16} /> },
  { key: "customers", label: "客户档案", icon: <UserRound size={16} /> },
  { key: "converter", label: "KG/M/码换算", icon: <Calculator size={16} /> },
  { key: "settings", label: "设置", icon: <Settings size={16} /> },
  { key: "history", label: "合同记录", icon: <History size={16} /> },
];

async function api<T>(path: string, options?: RequestInit, timeoutMs = 1200): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    signal: controller.signal,
    headers: { "Content-Type": "application/json", ...(options?.headers || {}) },
  }).finally(() => window.clearTimeout(timer));
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "请求失败");
  return data;
}

function money(value: number) {
  return Number(value || 0).toLocaleString("zh-CN", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

function recalc(row: DetailRow): DetailRow {
  const unit = Number(row.unit_price || 0);
  const qty = Number(row.qty_kg || 0);
  return { ...row, amount: Math.round(unit * qty * 10) / 10 };
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function App() {
  const [activeTab, setActiveTab] = useState<TabKey>("generate");
  const [chatText, setChatText] = useState("6359, 5# 562kg, 13# 3000米, 21# 5000米, 35天后发货");
  const [customerText, setCustomerText] = useState("");
  const [rows, setRows] = useState<DetailRow[]>([]);
  const [customer, setCustomer] = useState<Customer>(emptyCustomer);
  const [profiles, setProfiles] = useState<Customer[]>([]);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [matches, setMatches] = useState<FabricRecord[]>([]);
  const [settings, setSettings] = useState<WebSettings>({ templatePath: "", outputRoot: "", priceDbPath: "", preferredPriceColumn: "默认净布KG价" });
  const [contractNo, setContractNo] = useState("");
  const [signDate, setSignDate] = useState("");
  const [signPlace, setSignPlace] = useState("佛山");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchColor, setSearchColor] = useState("");
  const [status, setStatus] = useState("正在连接本地合同 API...");
  const [summary, setSummary] = useState({ total: 0, upper: "零元整" });
  const [downloadUrl, setDownloadUrl] = useState("");
  const [ocrRaw, setOcrRaw] = useState("");
  const [ocrKind, setOcrKind] = useState<"order" | "customer">("order");
  const [converter, setConverter] = useState({ fabricNo: "", color: "", amount: "1", unit: "kg", quantification: "", kgPrice: "", pieceWeight: "" });
  const [converterResult, setConverterResult] = useState<any>(null);
  const [demoMode, setDemoMode] = useState(false);

  useEffect(() => {
    refreshDefaults();
  }, []);

  useEffect(() => {
    api<{ total: number; upper: string }>("/api/summary", { method: "POST", body: JSON.stringify({ rows }) })
      .then(setSummary)
      .catch(() => {
        const total = rows.reduce((sum, row) => sum + Number(row.amount || 0), 0);
        setSummary({ total, upper: "请连接本地 API 后查看人民币大写" });
      }, 60000);
  }, [rows]);

  const missingCustomer = useMemo(() => {
    const labels: Array<[keyof Customer, string]> = [
      ["name", "客户名称"],
      ["tax_id", "税号"],
      ["address", "地址"],
      ["phone", "电话"],
      ["bank", "开户行"],
      ["account", "账号"],
    ];
    return labels.filter(([key]) => !customer[key]).map(([, label]) => label);
  }, [customer]);

  async function refreshDefaults() {
    try {
      const data = await api<any>("/api/defaults");
      setDemoMode(false);
      setContractNo(data.contractNo);
      setSignDate(data.signDate);
      setSignPlace(data.signPlace);
      setSettings({
        templatePath: data.templatePath,
        outputRoot: data.outputRoot,
        priceDbPath: data.priceDbPath,
        preferredPriceColumn: data.preferredPriceColumn,
        fabricCount: data.fabricCount,
      });
      setProfiles(data.profiles || []);
      setHistory(data.history || []);
      setStatus(`已连接本地 API。产品数据库 ${data.fabricCount} 条，客户档案 ${data.profiles?.length || 0} 条。`);
    } catch {
      setDemoMode(true);
      setContractNo(todayContractNo());
      setSignDate(todayChineseDate());
      setSignPlace("佛山");
      setSettings({
        templatePath: "在线演示模式不读取本地模板",
        outputRoot: "在线演示模式不写入本地文件",
        priceDbPath: "内置演示数据库",
        preferredPriceColumn: "默认净布KG价",
        fabricCount: demoRecords.length,
      });
      setProfiles(demoProfiles);
      setHistory(demoHistory);
      setStatus("在线演示模式：本地合同 API 未连接，识别/换算/客户档案使用浏览器内置示例逻辑。");
    }
  }

  async function parseChat() {
    try {
      const data = await api<{ rows: DetailRow[]; warnings: string[] }>("/api/parse-chat", {
        method: "POST",
        body: JSON.stringify({ text: chatText, priceColumn: settings.preferredPriceColumn }),
      });
      setRows(data.rows);
      setWarnings(data.warnings || []);
      setStatus(data.rows.length ? `已识别 ${data.rows.length} 条明细，请核对。` : "没有识别出明细，请补充面料编号、色号和数量。");
    } catch {
      setDemoMode(true);
      const data = demoParseChatText(chatText);
      setRows(data.rows);
      setWarnings(data.warnings);
      setStatus(data.rows.length ? `在线演示模式已识别 ${data.rows.length} 条明细。` : "在线演示模式没有识别出明细，请输入面料编号、色号和数量。");
    }
  }

  async function parseCustomerText(source = customerText) {
    try {
      const data = await api<{ customer: Customer }>("/api/parse-customer", { method: "POST", body: JSON.stringify({ text: source }) });
      setCustomer((prev) => ({ ...prev, ...Object.fromEntries(Object.entries(data.customer).filter(([, v]) => v)) } as Customer));
      setStatus("客户资料已填入，请核对后保存或生成合同。");
    } catch {
      setDemoMode(true);
      const data = demoParseCustomerText(source);
      setCustomer((prev) => ({ ...prev, ...Object.fromEntries(Object.entries(data).filter(([, v]) => v)) } as Customer));
      setStatus("在线演示模式已填入客户资料；正式生成请连接本地 API。");
    }
  }

  async function searchFabric() {
    try {
      const params = new URLSearchParams({ q: searchQuery, color: searchColor });
      const data = await api<FabricRecord[]>(`/api/fabric/search?${params.toString()}`);
      setMatches(data);
      setStatus(`数据库匹配 ${data.length} 条结果。`);
    } catch {
      setDemoMode(true);
      const data = demoRecords.filter((item) => (!searchQuery || item.fabric_no.includes(searchQuery)) && (!searchColor || item.color.includes(searchColor)));
      setMatches(data);
      setStatus(`在线演示模式匹配 ${data.length} 条演示数据。`);
    }
  }

  function addRecord(record: FabricRecord) {
    setRows((prev) => [
      ...prev,
      recalc({
        ...emptyRow,
        fabric_no: record.fabric_no,
        color: record.color,
        composition: record.composition,
        width_cm: record.width,
        weight_gsm: record.weight,
        unit_price: Number(record.unit_price || record.net_price || record.default_net_kg_price || 0),
        remark: "来自数据库匹配",
      }),
    ]);
  }

  function updateRow(index: number, key: keyof DetailRow, value: string) {
    setRows((prev) =>
      prev.map((row, idx) => {
        if (idx !== index) return row;
        const next = { ...row, [key]: ["unit_price", "qty_kg", "amount"].includes(key) ? Number(value) : value };
        return key === "unit_price" || key === "qty_kg" ? recalc(next) : next;
      }),
    );
  }

  async function saveProfile() {
    try {
      const data = await api<{ profiles: Customer[] }>("/api/profiles/save", { method: "POST", body: JSON.stringify({ customer }) });
      setProfiles(data.profiles || []);
      setStatus("客户档案已保存。");
    } catch {
      setDemoMode(true);
      setProfiles((prev) => [customer, ...prev.filter((item) => item.name !== customer.name)]);
      setStatus("在线演示模式：客户档案已临时保存到当前浏览器页面，刷新后不会保留。");
    }
  }

  async function deleteProfile(name: string) {
    try {
      const data = await api<{ profiles: Customer[] }>("/api/profiles/delete", { method: "POST", body: JSON.stringify({ name }) });
      setProfiles(data.profiles || []);
      setStatus("客户档案已删除。");
    } catch {
      setDemoMode(true);
      setProfiles((prev) => prev.filter((item) => item.name !== name));
      setStatus("在线演示模式：已从当前页面临时删除客户档案。");
    }
  }

  async function generateContract() {
    try {
      const data = await api<{ path: string; downloadUrl: string; uppercase: string; total: number }>("/api/generate", {
        method: "POST",
        body: JSON.stringify({ customer, rows, contractNo, signDate, signPlace, outputRoot: settings.outputRoot, templatePath: settings.templatePath }),
      });
      setDownloadUrl(`${API_BASE}${data.downloadUrl}`);
      setSummary({ total: data.total, upper: data.uppercase });
      setStatus(`合同已生成并尝试自动打开：${data.path}`);
      await refreshDefaults();
    } catch {
      setDemoMode(true);
      const preview = { mode: "online-demo", contractNo, signDate, signPlace, customer, rows, total: summary.total, note: "在线演示模式不会生成真实Excel合同；正式合同请连接本地API。" };
      const blob = new Blob([JSON.stringify(preview, null, 2)], { type: "application/json;charset=utf-8" });
      setDownloadUrl(URL.createObjectURL(blob));
      setHistory((prev) => [{ time: new Date().toLocaleString("zh-CN"), customer: customer.name || "演示客户", contract_no: contractNo, total: String(summary.total), path: "在线演示预览" }, ...prev]);
      setStatus("在线演示模式已生成预览文件。正式 Excel 合同需要运行本地 Python 后端。");
    }
  }

  async function uploadOcr(file: File) {
    try {
      const data = await fileToBase64(file);
      const result = await api<any>("/api/ocr", { method: "POST", body: JSON.stringify({ filename: file.name, data, kind: ocrKind }) }, 60000);
      setOcrRaw(result.rawText || "");
      if (ocrKind === "order") {
        setRows(result.rows || []);
        setWarnings(result.warnings || []);
        setActiveTab("generate");
        setStatus(`截图识别完成，生成 ${result.rows?.length || 0} 条明细。`);
      } else {
        setCustomer((prev) => ({ ...prev, ...Object.fromEntries(Object.entries(result.customer || {}).filter(([, v]) => v)) } as Customer));
        setActiveTab("customers");
        setStatus("客户截图识别完成，请核对客户档案。");
      }
    } catch {
      setDemoMode(true);
      const simulatedText = ocrKind === "order"
        ? demoOcrText
        : "公司名称：浙江艺纺纺织品有限公司\n地址：浙江省嘉兴市海宁市周王庙镇桑梓南路16号\n电话：0573-87939510\n开户行：中国银行海宁支行\n账号：364958338141\n税号：913304816661977198";
      setOcrRaw(`在线演示模式：浏览器版没有真实 Windows OCR 后端，以下为模拟识别结果。\n\n${simulatedText}`);
      if (ocrKind === "order") {
        const data = demoParseChatText(`6359, ${simulatedText}`);
        setRows(data.rows);
        setWarnings(data.warnings);
        setActiveTab("generate");
        setStatus("在线演示模式已模拟截图识别并生成明细。正式OCR请运行本地API。");
      } else {
        setCustomer((prev) => ({ ...prev, ...demoParseCustomerText(simulatedText) }));
        setActiveTab("customers");
        setStatus("在线演示模式已模拟客户截图识别。正式OCR请运行本地API。");
      }
    }
  }

  async function pasteClipboardImage() {
    if (!navigator.clipboard || !("read" in navigator.clipboard)) {
      setStatus("当前浏览器不支持直接读取剪贴板图片，请使用上传截图。");
      return;
    }
    const items = await (navigator.clipboard as any).read();
    for (const item of items) {
      const imageType = item.types.find((type: string) => type.startsWith("image/"));
      if (imageType) {
        const blob = await item.getType(imageType);
        const file = new File([blob], `clipboard-${Date.now()}.png`, { type: imageType });
        await uploadOcr(file);
        return;
      }
    }
    setStatus("剪贴板里没有图片。请先截图复制，再点击粘贴剪贴板截图。");
  }

  async function runConverter() {
    try {
      const result = await api<any>("/api/convert", {
        method: "POST",
        body: JSON.stringify({
          fabricNo: converter.fabricNo,
          color: converter.color,
          amount: Number(converter.amount || 0),
          unit: converter.unit,
          quantification: Number(converter.quantification || 0),
          kgPrice: Number(converter.kgPrice || 0),
          pieceWeight: Number(converter.pieceWeight || 0),
        }),
      });
      setConverterResult(result);
      setConverter((prev) => ({ ...prev, quantification: String(result.quantification || prev.quantification), kgPrice: String(result.kgPrice || prev.kgPrice) }));
    } catch {
      setDemoMode(true);
      const result = demoConvert(converter);
      setConverterResult(result);
      setConverter((prev) => ({ ...prev, fabricNo: prev.fabricNo || "6359", quantification: String(result.quantification), kgPrice: String(result.kgPrice) }));
      setStatus("在线演示模式已完成换算。正式数据库换算请连接本地API。");
    }
  }

  async function saveSettings() {
    try {
      const data = await api<WebSettings>("/api/settings", { method: "POST", body: JSON.stringify(settings) });
      setSettings(data);
      setStatus(`设置已保存，数据库 ${data.fabricCount || 0} 条。`);
    } catch {
      setDemoMode(true);
      setStatus("在线演示模式：设置已在页面中临时更新；正式保存需要连接本地API。");
    }
  }

  return (
    <main className="app">
      <header className="topbar">
        <div>
          <div className="eyebrow">Web Preview</div>
          <h1>销售合同生成工具</h1>
          <p>{status}</p>
          {demoMode && <div className="demo-banner">在线演示模式：按钮可演示，但真实 Excel 生成、真实 OCR、真实数据库更新需要运行本地后端。</div>}
        </div>
        <button className="ghost" onClick={refreshDefaults}><RefreshCw size={16} /> 刷新数据</button>
      </header>

      <nav className="tabs">
        {tabs.map((tab) => (
          <button key={tab.key} className={activeTab === tab.key ? "active" : ""} onClick={() => setActiveTab(tab.key)}>
            {tab.icon}{tab.label}
          </button>
        ))}
      </nav>

      {activeTab === "generate" && (
        <section className="generate-grid">
          <aside className="panel slim-panel">
            <div className="section-title"><Sparkles size={18} /> 订单入口</div>
            <label>粘贴客户下单文字</label>
            <textarea value={chatText} onChange={(e) => setChatText(e.target.value)} />
            <button className="secondary" onClick={parseChat}>识别订单文字</button>
            <div className="compact-search">
              <div className="section-title"><Database size={18} /> 数据库匹配</div>
              <div className="inline">
                <input value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder="面料编号" />
                <input value={searchColor} onChange={(e) => setSearchColor(e.target.value)} placeholder="色号" />
                <button className="icon" onClick={searchFabric}><Search size={17} /></button>
              </div>
              <div className="match-list">
                {matches.slice(0, 7).map((item, idx) => (
                  <button key={`${item.fabric_no}-${item.color}-${idx}`} onClick={() => addRecord(item)}>
                    <strong>{item.fabric_no} {item.color}</strong>
                    <span>{item.width}cm / {item.weight}g / ¥{item.unit_price || item.net_price || item.default_net_kg_price} / 量化 {item.quantification || "-"}</span>
                  </button>
                ))}
              </div>
            </div>
          </aside>

          <section className="panel table-panel">
            <div className="table-header">
              <div>
                <div className="section-title"><FileSpreadsheet size={18} /> 合同明细</div>
                <p>生成前以这张表为准。截图和文字识别结果都会先进入这里。</p>
              </div>
              <button className="ghost" onClick={() => setRows((prev) => [...prev, emptyRow])}>添加空白明细</button>
            </div>
            {warnings.length > 0 && <div className="warning-box">{warnings.map((item, idx) => <div key={idx}>{item}</div>)}</div>}
            <DetailTable rows={rows} updateRow={updateRow} removeRow={(idx) => setRows((prev) => prev.filter((_, i) => i !== idx))} />
          </section>

          <aside className="panel generate-panel">
            <div className="section-title"><CheckCircle2 size={18} /> 生成合同</div>
            <div className="metric"><span>金额合计</span><strong>¥{money(summary.total)}</strong><small>{summary.upper}</small></div>
            <button className="primary" onClick={generateContract}>生成合同</button>
            {downloadUrl && <a className="download" href={downloadUrl} download={demoMode ? "合同演示预览.json" : undefined}>下载刚生成的合同</a>}
            <label>合同编号</label><input value={contractNo} onChange={(e) => setContractNo(e.target.value)} />
            <label>签订时间</label><input value={signDate} onChange={(e) => setSignDate(e.target.value)} />
            <label>签订地点</label><input value={signPlace} onChange={(e) => setSignPlace(e.target.value)} />
            <div className="customer-mini">
              <div className="section-title"><UserRound size={18} /> 当前客户</div>
              <input value={customer.name} onChange={(e) => setCustomer({ ...customer, name: e.target.value })} placeholder="客户名称" />
              <button className="ghost" onClick={() => setActiveTab("customers")}>编辑完整客户资料</button>
              {missingCustomer.length > 0 && <div className="soft-warning">缺少：{missingCustomer.join("、")}</div>}
            </div>
          </aside>
        </section>
      )}

      {activeTab === "ocr" && (
        <section className="two-column">
          <div className="panel page-card">
            <div className="section-title"><FileImage size={18} /> 截图识别</div>
            <p>上传订单截图或客户开票资料截图。识别结果不会直接生成合同，仍需回到明细表核对。</p>
            <div className="segmented">
              <button className={ocrKind === "order" ? "active" : ""} onClick={() => setOcrKind("order")}>订单截图</button>
              <button className={ocrKind === "customer" ? "active" : ""} onClick={() => setOcrKind("customer")}>客户资料截图</button>
            </div>
            <label className="upload-zone">
              <input type="file" accept="image/*" onChange={(e) => e.target.files?.[0] && uploadOcr(e.target.files[0])} />
              <FileImage size={32} />
              <strong>选择截图识别</strong>
              <span>支持 PNG / JPG / BMP / WebP</span>
            </label>
            <button className="secondary" onClick={pasteClipboardImage}>粘贴剪贴板截图</button>
          </div>
          <div className="panel page-card">
            <div className="section-title"><Archive size={18} /> 识别原文</div>
            <textarea className="raw-text" value={ocrRaw} onChange={(e) => setOcrRaw(e.target.value)} placeholder="截图识别原文会显示在这里。" />
            <button className="secondary" onClick={() => ocrKind === "customer" ? parseCustomerText(ocrRaw) : setChatText(ocrRaw)}>把原文送去文字识别</button>
          </div>
        </section>
      )}

      {activeTab === "customers" && (
        <section className="two-column customers-layout">
          <div className="panel page-card">
            <div className="section-title"><UserRound size={18} /> 客户档案</div>
            <div className="profile-list">
              {profiles.map((profile) => (
                <button key={profile.name} onClick={() => setCustomer(profile)}>
                  <strong>{profile.name}</strong><span>{profile.tax_id || "未填税号"}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="panel page-card">
            <div className="section-title"><FolderCog size={18} /> 客户资料编辑</div>
            <div className="form-grid">
              {Object.entries(customer).map(([key, value]) => (
                <label key={key}>{({ name: "客户名称", tax_id: "税号", address: "地址", phone: "电话", bank: "开户行", account: "账号" } as any)[key]}
                  <input value={value} onChange={(e) => setCustomer((prev) => ({ ...prev, [key]: e.target.value }))} />
                </label>
              ))}
            </div>
            <label>粘贴微信识别出的开票资料文字</label>
            <textarea value={customerText} onChange={(e) => setCustomerText(e.target.value)} placeholder="公司名称、地址、电话、开户行、账号、税号..." />
            <div className="button-row">
              <button className="secondary" onClick={() => parseCustomerText()}>识别并填入</button>
              <button className="ghost" onClick={saveProfile}>保存客户档案</button>
              <button className="danger" onClick={() => customer.name && deleteProfile(customer.name)}>删除当前客户</button>
            </div>
          </div>
        </section>
      )}

      {activeTab === "converter" && (
        <section className="two-column">
          <div className="panel page-card">
            <div className="section-title"><Calculator size={18} /> KG / M / 码 / 条数换算器</div>
            <div className="form-grid">
              <label>面料编号<input value={converter.fabricNo} onChange={(e) => setConverter({ ...converter, fabricNo: e.target.value })} /></label>
              <label>色号<input value={converter.color} onChange={(e) => setConverter({ ...converter, color: e.target.value })} /></label>
              <label>输入数值<input value={converter.amount} onChange={(e) => setConverter({ ...converter, amount: e.target.value })} /></label>
              <label>单位<select value={converter.unit} onChange={(e) => setConverter({ ...converter, unit: e.target.value })}><option value="kg">KG</option><option value="meter">M / 米</option><option value="yard">码</option><option value="pieces">条数</option></select></label>
              <label>量化 Meter/KG<input value={converter.quantification} onChange={(e) => setConverter({ ...converter, quantification: e.target.value })} placeholder="可由面料编号自动读取" /></label>
              <label>KG价<input value={converter.kgPrice} onChange={(e) => setConverter({ ...converter, kgPrice: e.target.value })} placeholder="可由数据库自动读取" /></label>
              <label>参考条重 KG/条<input value={converter.pieceWeight} onChange={(e) => setConverter({ ...converter, pieceWeight: e.target.value })} /></label>
            </div>
            <button className="primary" onClick={runConverter}>换算</button>
          </div>
          <div className="panel page-card">
            <div className="section-title"><CheckCircle2 size={18} /> 换算结果</div>
            {converterResult ? (
              <div className="result-grid">
                <div><span>KG</span><strong>{converterResult.kg}</strong></div>
                <div><span>米</span><strong>{converterResult.meter}</strong></div>
                <div><span>码</span><strong>{converterResult.yard}</strong></div>
                <div><span>条数</span><strong>{converterResult.pieces || "-"}</strong></div>
                <div><span>KG价</span><strong>¥{converterResult.kgPrice}</strong></div>
                <div><span>米价</span><strong>¥{converterResult.meterPrice}</strong></div>
                <div><span>码价</span><strong>¥{converterResult.yardPrice}</strong></div>
                <div><span>量化</span><strong>{converterResult.quantification}</strong></div>
              </div>
            ) : <div className="empty">输入数值后点击换算。</div>}
          </div>
        </section>
      )}

      {activeTab === "settings" && (
        <section className="panel page-card settings-page">
          <div className="section-title"><Settings size={18} /> 设置</div>
          <div className="form-grid settings-grid">
            <label>合同模板路径<input value={settings.templatePath} onChange={(e) => setSettings({ ...settings, templatePath: e.target.value })} /></label>
            <label>合同输出位置<input value={settings.outputRoot} onChange={(e) => setSettings({ ...settings, outputRoot: e.target.value })} /></label>
            <label>面料数据库路径<input value={settings.priceDbPath} onChange={(e) => setSettings({ ...settings, priceDbPath: e.target.value })} /></label>
            <label>默认单价列<input value={settings.preferredPriceColumn} onChange={(e) => setSettings({ ...settings, preferredPriceColumn: e.target.value })} /></label>
          </div>
          <p>保存设置会立即重载数据库。当前数据库：{settings.fabricCount || 0} 条。</p>
          <button className="primary settings-save" onClick={saveSettings}>保存设置并重载数据库</button>
        </section>
      )}

      {activeTab === "history" && (
        <section className="panel page-card">
          <div className="section-title"><History size={18} /> 合同记录</div>
          <div className="history-list">
            {history.map((item, idx) => (
              <div className="history" key={idx}>
                <strong>{item.customer}</strong>
                <span>{item.time} · {item.contract_no} · ¥{item.total}</span>
                <small>{item.path}</small>
              </div>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}

function DetailTable({ rows, updateRow, removeRow }: { rows: DetailRow[]; updateRow: (index: number, key: keyof DetailRow, value: string) => void; removeRow: (index: number) => void }) {
  return (
    <div className="datatable">
      <table>
        <thead>
          <tr>
            <th>面料</th><th>颜色</th><th>成分</th><th>幅宽</th><th>克重</th><th>单价</th><th>数量KG</th><th>金额</th><th>发货日期</th><th></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, idx) => (
            <tr key={idx}>
              {(["fabric_no", "color", "composition", "width_cm", "weight_gsm", "unit_price", "qty_kg", "amount", "delivery_date"] as Array<keyof DetailRow>).map((key) => (
                <td key={key}><input value={String(row[key] ?? "")} onChange={(e) => updateRow(idx, key, e.target.value)} /></td>
              ))}
              <td><button className="small danger" onClick={() => removeRow(idx)}><Trash2 size={14} /></button></td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length === 0 && <div className="empty">粘贴订单文字、上传截图或从数据库添加明细。</div>}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
