import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Archive,
  Calculator,
  CheckCircle2,
  Database,
  Download,
  FileSpreadsheet,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  UserRound,
} from "lucide-react";
import "./styles.css";

const API_BASE = import.meta.env.VITE_API_BASE || "http://127.0.0.1:8787";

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
};

type HistoryItem = {
  time: string;
  customer: string;
  contract_no: string;
  total: string;
  path: string;
};

const emptyCustomer: Customer = {
  name: "",
  tax_id: "",
  address: "",
  phone: "",
  bank: "",
  account: "",
};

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

function App() {
  const [chatText, setChatText] = useState("6359, 5# 562kg, 13# 3000米, 21# 5000米, 35天后发货");
  const [customerText, setCustomerText] = useState("");
  const [rows, setRows] = useState<DetailRow[]>([]);
  const [customer, setCustomer] = useState<Customer>(emptyCustomer);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [profiles, setProfiles] = useState<Customer[]>([]);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [contractNo, setContractNo] = useState("");
  const [signDate, setSignDate] = useState("");
  const [signPlace, setSignPlace] = useState("佛山");
  const [outputRoot, setOutputRoot] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchColor, setSearchColor] = useState("");
  const [matches, setMatches] = useState<FabricRecord[]>([]);
  const [status, setStatus] = useState("正在连接本地合同 API...");
  const [summary, setSummary] = useState({ total: 0, upper: "零元整" });
  const [downloadUrl, setDownloadUrl] = useState("");

  useEffect(() => {
    api<any>("/api/defaults")
      .then((data) => {
        setContractNo(data.contractNo);
        setSignDate(data.signDate);
        setSignPlace(data.signPlace);
        setOutputRoot(data.outputRoot);
        setProfiles(data.profiles || []);
        setHistory(data.history || []);
        setStatus(`已连接。产品数据库 ${data.fabricCount} 条，客户档案 ${data.profiles?.length || 0} 条。`);
      })
      .catch((err) => setStatus(`无法连接本地 API：${err.message}`));
  }, []);

  useEffect(() => {
    api<{ total: number; upper: string }>("/api/summary", {
      method: "POST",
      body: JSON.stringify({ rows }),
    })
      .then(setSummary)
      .catch(() => {
        const total = rows.reduce((sum, row) => sum + Number(row.amount || 0), 0);
        setSummary({ total, upper: "请连接本地 API 后查看人民币大写" });
      });
  }, [rows]);

  const missingCustomer = useMemo(() => {
    const checks: Array<[keyof Customer, string]> = [
      ["name", "客户名称"],
      ["tax_id", "税号"],
      ["address", "地址"],
      ["phone", "电话"],
      ["bank", "开户行"],
      ["account", "账号"],
    ];
    return checks.filter(([key]) => !customer[key]).map(([, label]) => label);
  }, [customer]);

  async function parseChat() {
    const data = await api<{ rows: DetailRow[]; warnings: string[] }>("/api/parse-chat", {
      method: "POST",
      body: JSON.stringify({ text: chatText, priceColumn: "默认净布KG价" }),
    });
    setRows(data.rows);
    setWarnings(data.warnings || []);
    setStatus(data.rows.length ? `已识别 ${data.rows.length} 条明细，请核对。` : "没有识别出明细，请补充面料编号、色号和数量。");
  }

  async function parseCustomer() {
    const data = await api<{ customer: Customer }>("/api/parse-customer", {
      method: "POST",
      body: JSON.stringify({ text: customerText }),
    });
    setCustomer((prev) => ({ ...prev, ...Object.fromEntries(Object.entries(data.customer).filter(([, v]) => v)) } as Customer));
    setStatus("客户资料已填入，请核对后保存或生成合同。");
  }

  async function saveProfile() {
    const data = await api<{ profiles: Customer[] }>("/api/profiles/save", {
      method: "POST",
      body: JSON.stringify({ customer }),
    });
    setProfiles(data.profiles || []);
    setStatus("客户档案已保存。");
  }

  async function searchFabric() {
    const params = new URLSearchParams({ q: searchQuery, color: searchColor });
    const data = await api<FabricRecord[]>(`/api/fabric/search?${params.toString()}`);
    setMatches(data);
    setStatus(`数据库匹配 ${data.length} 条结果。`);
  }

  function useFabric(record: FabricRecord) {
    const next = recalc({
      ...emptyRow,
      fabric_no: record.fabric_no,
      color: record.color,
      composition: record.composition,
      width_cm: record.width,
      weight_gsm: record.weight,
      unit_price: Number(record.net_price || record.default_net_kg_price || 0),
      remark: "来自数据库匹配",
    });
    setRows((prev) => [...prev, next]);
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

  async function generateContract() {
    const data = await api<{ path: string; downloadUrl: string; uppercase: string; total: number }>("/api/generate", {
      method: "POST",
      body: JSON.stringify({ customer, rows, contractNo, signDate, signPlace, outputRoot }),
    });
    setDownloadUrl(`${API_BASE}${data.downloadUrl}`);
    setSummary({ total: data.total, upper: data.uppercase });
    setStatus(`合同已生成并尝试自动打开：${data.path}`);
  }

  return (
    <main className="app">
      <header className="topbar">
        <div>
          <div className="eyebrow">Web Preview</div>
          <h1>销售合同生成工具</h1>
          <p>{status}</p>
        </div>
        <div className="top-actions">
          <button className="ghost" onClick={() => window.location.reload()}>
            <RefreshCw size={16} /> 刷新
          </button>
          <button className="danger" onClick={() => { setRows([]); setWarnings([]); setDownloadUrl(""); }}>
            <Trash2 size={16} /> 清空明细
          </button>
        </div>
      </header>

      <section className="workspace">
        <aside className="panel input-panel">
          <div className="section-title"><Sparkles size={18} /> 快速录入</div>
          <label>粘贴客户下单文字</label>
          <textarea value={chatText} onChange={(e) => setChatText(e.target.value)} />
          <button className="secondary" onClick={parseChat}>识别订单文字</button>

          <label>粘贴微信识别出的客户开票文字</label>
          <textarea value={customerText} onChange={(e) => setCustomerText(e.target.value)} placeholder="公司名称、地址、电话、开户行、账号、税号..." />
          <div className="button-row">
            <button className="secondary" onClick={parseCustomer}><UserRound size={16} /> 填入客户资料</button>
            <button className="ghost" onClick={saveProfile}>保存档案</button>
          </div>

          <div className="divider" />
          <div className="section-title"><Database size={18} /> 数据库匹配</div>
          <div className="inline">
            <input value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder="面料编号" onKeyDown={(e) => e.key === "Enter" && searchFabric()} />
            <input value={searchColor} onChange={(e) => setSearchColor(e.target.value)} placeholder="色号" onKeyDown={(e) => e.key === "Enter" && searchFabric()} />
            <button className="icon" onClick={searchFabric}><Search size={17} /></button>
          </div>
          <div className="match-list">
            {matches.map((item, idx) => (
              <button key={`${item.fabric_no}-${item.color}-${idx}`} onClick={() => useFabric(item)}>
                <strong>{item.fabric_no} {item.color}</strong>
                <span>{item.width}cm / {item.weight}g / ¥{item.net_price || item.default_net_kg_price}</span>
              </button>
            ))}
          </div>
        </aside>

        <section className="panel table-panel">
          <div className="table-header">
            <div>
              <div className="section-title"><FileSpreadsheet size={18} /> 合同明细</div>
              <p>所有识别结果都先进入这里，生成前以这张表为准。</p>
            </div>
            <button className="ghost" onClick={() => setRows((prev) => [...prev, emptyRow])}>添加空白明细</button>
          </div>
          {warnings.length > 0 && (
            <div className="warning-box">
              {warnings.map((item, idx) => <div key={idx}>{item}</div>)}
            </div>
          )}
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
                      <td key={key}>
                        <input value={String(row[key] ?? "")} onChange={(e) => updateRow(idx, key, e.target.value)} />
                      </td>
                    ))}
                    <td><button className="small danger" onClick={() => setRows((prev) => prev.filter((_, i) => i !== idx))}>删除</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length === 0 && <div className="empty">粘贴订单文字或从数据库添加明细。</div>}
          </div>
        </section>

        <aside className="panel generate-panel">
          <div className="section-title"><CheckCircle2 size={18} /> 生成合同</div>
          <div className="metric">
            <span>金额合计</span>
            <strong>¥{money(summary.total)}</strong>
            <small>{summary.upper}</small>
          </div>
          <button className="primary" onClick={generateContract}><FileSpreadsheet size={18} /> 生成合同</button>
          {downloadUrl && <a className="download" href={downloadUrl}><Download size={16} /> 下载刚生成的合同</a>}

          <label>合同编号</label>
          <input value={contractNo} onChange={(e) => setContractNo(e.target.value)} />
          <label>签订时间</label>
          <input value={signDate} onChange={(e) => setSignDate(e.target.value)} />
          <label>签订地点</label>
          <input value={signPlace} onChange={(e) => setSignPlace(e.target.value)} />

          <div className="customer-card">
            <div className="section-title"><UserRound size={18} /> 客户资料</div>
            {Object.entries(customer).map(([key, value]) => (
              <input key={key} value={value} onChange={(e) => setCustomer((prev) => ({ ...prev, [key]: e.target.value }))} placeholder={{
                name: "客户名称",
                tax_id: "税号",
                address: "地址",
                phone: "电话",
                bank: "开户行",
                account: "账号",
              }[key]} />
            ))}
            {missingCustomer.length > 0 && <div className="soft-warning">缺少：{missingCustomer.join("、")}</div>}
          </div>

          <div className="mini-list">
            <div className="section-title"><Archive size={18} /> 最近合同</div>
            {history.slice(0, 4).map((item, idx) => (
              <div className="history" key={idx}>
                <strong>{item.customer}</strong>
                <span>{item.contract_no} · ¥{item.total}</span>
              </div>
            ))}
          </div>

          <div className="mini-list">
            <div className="section-title"><Calculator size={18} /> 客户档案</div>
            {profiles.slice(0, 5).map((profile, idx) => (
              <button className="profile" key={idx} onClick={() => setCustomer(profile)}>
                {profile.name}
              </button>
            ))}
          </div>
        </aside>
      </section>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
