import { useEffect, useState } from "react";
import { useSettings } from "../../data/hooks";
import { saveSetting } from "../../data/settings";
import { CLAUDE_SYNC_EVENT, fetchMailbox, parseConnectorLink } from "../../lib/mailbox";
import { Icon, toast } from "../../ui";

/** Settings card for the Claude connector: paste the link, test it, see when it last picked up meals. */
export function ConnectorCard() {
  const s = useSettings();
  const [link, setLink] = useState(s.connectorLink ?? "");
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => setLink(s.connectorLink ?? ""), [s.connectorLink]);
  const valid = !!parseConnectorLink(link);
  const saved = !!s.connectorLink && link.trim() === s.connectorLink;

  const save = async () => {
    await saveSetting("connectorLink", link.trim() || undefined);
    toast(link.trim() ? "Connector link saved" : "Connector removed");
    setStatus(null);
  };

  const test = async () => {
    setBusy(true); setStatus(null);
    try {
      if (!saved) await saveSetting("connectorLink", link.trim());
      const items = await fetchMailbox(link);
      setStatus({ ok: true, text: items.length ? `Connected. ${items.length} food${items.length === 1 ? "" : "s"} waiting; adding them now.` : "Connected. Nothing waiting." });
      if (items.length) window.dispatchEvent(new Event(CLAUDE_SYNC_EVENT));
    } catch (e) {
      setStatus({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card">
      <div className="card-head"><h2>Claude connector</h2>{s.connectorLink && <span className="tag ok">On</span>}</div>
      <p className="small muted">Lets Claude log meals straight into MoveMent. Paste your connector link: the same one you added in Claude under Settings → Connectors. It stays on this phone and is left out of backups.</p>
      <input className="input num" type="url" inputMode="url" autoComplete="off" autoCapitalize="off" spellCheck={false} placeholder="https://…workers.dev/mcp/…" value={link} onChange={(e) => { setLink(e.target.value); setStatus(null); }} aria-label="Connector link" />
      {link.trim() && !valid && <span className="help-err">That doesn't look right. It should start with https:// and end in /mcp/ followed by your key.</span>}
      <div className="grid2">
        <button className="btn" type="button" disabled={(!valid && !!link.trim()) || saved} onClick={save}>{saved ? <><Icon name="check" />Saved</> : link.trim() ? "Save" : "Remove"}</button>
        <button className="btn btn-primary" type="button" disabled={!valid || busy} onClick={test}><Icon name="sync" />{busy ? "Checking…" : "Test"}</button>
      </div>
      {status && <span className={`small ${status.ok ? "up" : "help-err"}`}>{status.text}</span>}
      {s.claudeLastSync && <span className="small muted">Last checked {new Date(s.claudeLastSync).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}. MoveMent checks every time you open it.</span>}
    </section>
  );
}
