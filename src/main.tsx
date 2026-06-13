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

const tabs: Array<{ key: TabKey; label: string; icon: React.ReactNode }> = [
  { key: "generate", label: "合同生成", icon: <FileSpreadsheet size={16} /> },
  { key: "ocr", label: "截图识别", icon: <FileImage size={16} /> },
  { key: "customers", label: "客户档案", icon: <UserRound size={16} /> },
  { key: "converter", label: "KG/M/码换算", icon: <Calculator size={16} /> },
  { key: "settings", label: "设置", icon: <Settings size={16} /> },
  { key: "history", label: "合同记录", icon: <History size={16} /> },
];

async function api<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: { "Content-Type": "application/json", ...(options?.headers || {}) },
  });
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

  useEffect(() => {
    refreshDefaults();
  }, []);

  useEffect(() => {
    api<{ total: number; upper: string }>("/api/summary", { method: "POST", body: JSON.stringify({ rows }) })
      .then(setSummary)
      .catch(() => {
        const total = rows.reduce((sum, row) => sum + Number(row.amount || 0), 0);
        setSummary({ total, upper: "请连接本地 API 后查看人民币大写" });
      });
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
    const data = await api<any>("/api/defaults");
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
    setStatus(`已连接。产品数据库 ${data.fabricCount} 条，客户档案 ${data.profiles?.length || 0} 条。`);
  }

  async function parseChat() {
    const data = await api<{ rows: DetailRow[]; warnings: string[] }>("/api/parse-chat", {
      method: "POST",
      body: JSON.stringify({ text: chatText, priceColumn: settings.preferredPriceColumn }),
    });
    setRows(data.rows);
    setWarnings(data.warnings || []);
    setStatus(data.rows.length ? `已识别 ${data.rows.length} 条明细，请核对。` : "没有识别出明细，请补充面料编号、色号和数量。");
  }

  async function parseCustomerText(source = customerText) {
    const data = await api<{ customer: Customer }>("/api/parse-customer", { method: "POST", body: JSON.stringify({ text: source }) });
    setCustomer((prev) => ({ ...prev, ...Object.fromEntries(Object.entries(data.customer).filter(([, v]) => v)) } as Customer));
    setStatus("客户资料已填入，请核对后保存或生成合同。");
  }

  async function searchFabric() {
    const params = new URLSearchParams({ q: searchQuery, color: searchColor });
    const data = await api<FabricRecord[]>(`/api/fabric/search?${params.toString()}`);
    setMatches(data);
    setStatus(`数据库匹配 ${data.length} 条结果。`);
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
    const data = await api<{ profiles: Customer[] }>("/api/profiles/save", { method: "POST", body: JSON.stringify({ customer }) });
    setProfiles(data.profiles || []);
    setStatus("客户档案已保存。");
  }

  async function deleteProfile(name: string) {
    const data = await api<{ profiles: Customer[] }>("/api/profiles/delete", { method: "POST", body: JSON.stringify({ name }) });
    setProfiles(data.profiles || []);
    setStatus("客户档案已删除。");
  }

  async function generateContract() {
    const data = await api<{ path: string; downloadUrl: string; uppercase: string; total: number }>("/api/generate", {
      method: "POST",
      body: JSON.stringify({ customer, rows, contractNo, signDate, signPlace, outputRoot: settings.outputRoot, templatePath: settings.templatePath }),
    });
    setDownloadUrl(`${API_BASE}${data.downloadUrl}`);
    setSummary({ total: data.total, upper: data.uppercase });
    setStatus(`合同已生成并尝试自动打开：${data.path}`);
    await refreshDefaults();
  }

  async function uploadOcr(file: File) {
    const data = await fileToBase64(file);
    const result = await api<any>("/api/ocr", { method: "POST", body: JSON.stringify({ filename: file.name, data, kind: ocrKind }) });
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
  }

  async function saveSettings() {
    const data = await api<WebSettings>("/api/settings", { method: "POST", body: JSON.stringify(settings) });
    setSettings(data);
    setStatus(`设置已保存，数据库 ${data.fabricCount || 0} 条。`);
  }

  return (
    <main className="app">
      <header className="topbar">
        <div>
          <div className="eyebrow">Web Preview</div>
          <h1>销售合同生成工具</h1>
          <p>{status}</p>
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
            {downloadUrl && <a className="download" href={downloadUrl}>下载刚生成的合同</a>}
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
