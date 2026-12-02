import { useRef, useState } from "react";
import { FileDown, FileText, Layers, PenLine, Printer, Sparkles } from "lucide-react";
import { AppLayout } from "@/components/AppLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { DOC_PRINT_CSS, MODES, PROVIDERS, STYLES, fileSafe, generateDocument, renderDocHtml, type ModeId, type ProviderId, type StyleId } from "@/lib/docplanet";

type Tab = "create" | "bulk" | "edit";
type BulkItem = { subject: string; status: "waiting" | "working" | "done" | "failed"; html?: string; error?: string };

const wrap = (title: string, body: string) => `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title><style>${DOC_PRINT_CSS}</style></head><body>${body}</body></html>`;
const downloadWord = (title: string, body: string) => {
  const blob = new Blob(["\ufeff", wrap(title, body)], { type: "application/msword" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `${fileSafe(title)}.doc`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
};
const printPdf = (title: string, body: string) => {
  const w = window.open("", "_blank");
  if (!w) return toast.error("Allow pop-ups to save as PDF");
  w.document.write(wrap(title, body)); w.document.close(); w.focus(); setTimeout(() => w.print(), 300);
};

const DocPlanet = () => {
  const [tab, setTab] = useState<Tab>("create");
  const [provider, setProvider] = useState<ProviderId>("openai");
  const [model, setModel] = useState(PROVIDERS[0].models[0]);
  const [customModel, setCustomModel] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [mode, setMode] = useState<ModeId>("exam_qa");
  const [style, setStyle] = useState<StyleId>("prep");
  const [count, setCount] = useState(20);
  const [subject, setSubject] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [docTitle, setDocTitle] = useState("Untitled document");
  const [docHtml, setDocHtml] = useState("");
  const [bulkText, setBulkText] = useState("");
  const [bulk, setBulk] = useState<BulkItem[]>([]);
  const editor = useRef<HTMLDivElement>(null);
  const p = PROVIDERS.find((x) => x.id === provider)!;
  const useModel = customModel.trim() || model;

  const ready = () => {
    if (!apiKey.trim()) { toast.error(`Paste your ${p.name} API key first`); return false; }
    return true;
  };
  const make = (s: string, onProgress?: (n: number) => void) =>
    generateDocument({ provider, model: useModel, apiKey: apiKey.trim(), subject: s, mode, count, onProgress })
      .then((doc) => ({ title: doc.title, html: renderDocHtml(doc, style) }));

  const createOne = async () => {
    if (!ready()) return;
    if (subject.trim().length < 3) return toast.error("Describe what the document is about");
    setBusy(true); setProgress(`0 of ${count} questions`);
    try {
      const out = await make(subject.trim(), (n) => setProgress(`${n} of ${count} questions`));
      setDocTitle(out.title); setDocHtml(out.html); setTab("edit");
      toast.success("Document ready. You can edit it before downloading.");
    } catch (e) { toast.error((e as Error).message || "Generation failed"); }
    finally { setBusy(false); setProgress(""); }
  };

  const runBulk = async () => {
    if (!ready()) return;
    const subjects = bulkText.split("\n").map((s) => s.trim()).filter((s) => s.length >= 3).slice(0, 50);
    if (!subjects.length) return toast.error("Add at least one topic, one per line");
    const items: BulkItem[] = subjects.map((s) => ({ subject: s, status: "waiting" }));
    setBulk(items); setBusy(true);
    for (let i = 0; i < items.length; i++) {
      items[i] = { ...items[i], status: "working" }; setBulk([...items]);
      try { const out = await make(items[i].subject); items[i] = { ...items[i], status: "done", html: out.html, subject: out.title || items[i].subject }; }
      catch (e) { items[i] = { ...items[i], status: "failed", error: (e as Error).message }; }
      setBulk([...items]);
    }
    setBusy(false);
    toast.success("Bulk generation finished");
  };

  const currentHtml = () => editor.current?.innerHTML ?? docHtml;
  const exec = (cmd: string, value?: string) => { document.execCommand(cmd, false, value); editor.current?.focus(); };

  return (
    <AppLayout>
      <section className="docplanet">
        <header className="dp-hero">
          <span className="eyebrow">SERVICE · FREE</span>
          <h1>DocPlanet</h1>
          <p>Create, edit and download professional exam-prep documents. Pick a style, choose any AI model and use your own key — generate one document or a whole batch at once.</p>
        </header>

        <div className="dp-tabs" role="tablist">
          <Button role="tab" aria-selected={tab === "create"} variant={tab === "create" ? "default" : "outline"} onClick={() => setTab("create")}><Sparkles /> Create</Button>
          <Button role="tab" aria-selected={tab === "bulk"} variant={tab === "bulk" ? "default" : "outline"} onClick={() => setTab("bulk")}><Layers /> Bulk</Button>
          <Button role="tab" aria-selected={tab === "edit"} variant={tab === "edit" ? "default" : "outline"} onClick={() => setTab("edit")}><PenLine /> Editor</Button>
        </div>

        {tab !== "edit" && (
          <div className="dp-panel">
            <div className="dp-grid">
              <div><Label>AI provider</Label>
                <Select value={provider} onValueChange={(v) => { const np = PROVIDERS.find((x) => x.id === v)!; setProvider(np.id); setModel(np.models[0]); }}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{PROVIDERS.map((x) => <SelectItem key={x.id} value={x.id}>{x.name}</SelectItem>)}</SelectContent>
                </Select></div>
              <div><Label>Model</Label>
                <Select value={model} onValueChange={setModel}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{p.models.map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}</SelectContent>
                </Select></div>
              <div><Label htmlFor="dp-custom">Other model name (optional)</Label><Input id="dp-custom" value={customModel} onChange={(e) => setCustomModel(e.target.value)} placeholder="Any model your key supports" /></div>
              <div><Label htmlFor="dp-key">Your API key</Label><Input id="dp-key" type="password" autoComplete="off" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder={p.keyHint} />
                <small className="text-muted-foreground">Used only in this tab and never saved.</small></div>
              <div><Label>Mode</Label>
                <Select value={mode} onValueChange={(v) => setMode(v as ModeId)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{MODES.map((m) => <SelectItem key={m.id} value={m.id}>{m.name}</SelectItem>)}</SelectContent>
                </Select><small className="text-muted-foreground">{MODES.find((m) => m.id === mode)?.hint}</small></div>
              <div><Label>Document style</Label>
                <Select value={style} onValueChange={(v) => setStyle(v as StyleId)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{STYLES.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent>
                </Select><small className="text-muted-foreground">{STYLES.find((s) => s.id === style)?.hint}</small></div>
              <div><Label htmlFor="dp-count">Questions per document</Label><Input id="dp-count" type="number" min={1} max={200} value={count} onChange={(e) => setCount(Math.max(1, Math.min(200, Number(e.target.value) || 1)))} /></div>
            </div>

            {tab === "create" ? (
              <div className="mt-4 space-y-3">
                <Label htmlFor="dp-subject">What is the document about?</Label>
                <Textarea id="dp-subject" rows={3} value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="e.g. AHIP 2026 Medicare certification final exam" />
                <Button disabled={busy} onClick={createOne}><Sparkles /> {busy ? `Generating… ${progress}` : "Generate document"}</Button>
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                <Label htmlFor="dp-bulk">Topics — one document per line (up to 50)</Label>
                <Textarea id="dp-bulk" rows={6} value={bulkText} onChange={(e) => setBulkText(e.target.value)} placeholder={"ABO Advance exam\nFlorida certified adjuster glossary\nAMCA billing & coding test"} />
                <Button disabled={busy} onClick={runBulk}><Layers /> {busy ? "Generating…" : "Generate all"}</Button>
                {bulk.length > 0 && (
                  <ul className="dp-bulk-list">
                    {bulk.map((b, i) => (
                      <li key={i}><FileText /><span className="flex-1">{b.subject}<small> · {b.status === "failed" ? b.error : b.status}</small></span>
                        {b.html && <>
                          <Button size="sm" variant="outline" onClick={() => { setDocTitle(b.subject); setDocHtml(b.html!); setTab("edit"); }}>Edit</Button>
                          <Button size="sm" variant="outline" onClick={() => downloadWord(b.subject, b.html!)}><FileDown /> Word</Button>
                          <Button size="sm" variant="outline" onClick={() => printPdf(b.subject, b.html!)}><Printer /> PDF</Button>
                        </>}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        )}

        {tab === "edit" && (
          <div className="dp-panel">
            <div className="dp-toolbar">
              <Input aria-label="Document title" value={docTitle} onChange={(e) => setDocTitle(e.target.value)} className="max-w-xs" />
              <Button size="sm" variant="outline" onClick={() => exec("bold")}><b>B</b></Button>
              <Button size="sm" variant="outline" onClick={() => exec("italic")}><i>I</i></Button>
              <Button size="sm" variant="outline" onClick={() => exec("underline")}><u>U</u></Button>
              <Button size="sm" variant="outline" onClick={() => exec("formatBlock", "h2")}>Heading</Button>
              <Button size="sm" variant="outline" onClick={() => exec("insertUnorderedList")}>List</Button>
              <span className="flex-1" />
              <Button size="sm" variant="outline" onClick={() => { setDocHtml(""); setDocTitle("Untitled document"); if (editor.current) editor.current.innerHTML = ""; }}>New blank</Button>
              <Button size="sm" onClick={() => downloadWord(docTitle, currentHtml())}><FileDown /> Word</Button>
              <Button size="sm" onClick={() => printPdf(docTitle, currentHtml())}><Printer /> PDF</Button>
            </div>
            <div className="dp-paper">
              <div ref={editor} className="dp-editable" contentEditable suppressContentEditableWarning aria-label="Document editor"
                dangerouslySetInnerHTML={{ __html: docHtml || "<p>Start typing your document, or generate one from the Create tab.</p>" }} key={docHtml.length + docTitle} />
            </div>
          </div>
        )}
      </section>
    </AppLayout>
  );
};

export default DocPlanet;
