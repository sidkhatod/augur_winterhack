import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Icon, save, store } from "../ui/kit";

type Contact = { name: string; phone: string };
const CAMPUS = (import.meta.env.VITE_CAMPUS_COUNSELLOR_PHONE as string | undefined) ?? "";

export default function CrisisSheet({ onClose }: { onClose: () => void }) {
  const nav = useNavigate();
  const [contact, setContact] = useState<Contact | null>(() => store<Contact | null>("augur.trusted", null));
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const saveContact = () => {
    if (!name.trim() || !/^[+\d][\d\s-]{6,}$/.test(phone.trim())) return;
    const c = { name: name.trim(), phone: phone.trim() };
    save("augur.trusted", c); setContact(c); setEditing(false);
  };
  return (
    <div className="crisis-bg" role="dialog" aria-modal>
      <div className="crisis-sheet">
        <button className="round close" onClick={onClose} aria-label="Close"><Icon name="close" /></button>
        <div className="crisis-heart"><Icon name="heart" size={30} /></div>
        <h1>You don't have to go through this alone</h1>
        <p className="muted">Talking to a person right now can really help. These are free and confidential.</p>

        <a className="c-opt main" href="tel:14416">
          <span className="c-ic"><Icon name="phone" /></span>
          <span className="grow"><b>Call Tele-MANAS · 14416</b><br /><span className="small">Free national helpline, 24/7, in many languages</span></span>
        </a>
        {CAMPUS && (
          <a className="c-opt" href={`tel:${CAMPUS}`}>
            <span className="c-ic"><Icon name="user" /></span>
            <span className="grow"><b>Call your campus counsellor</b><br /><span className="muted small">{CAMPUS}</span></span>
          </a>
        )}
        {contact && !editing ? (
          <a className="c-opt" href={`sms:${contact.phone}?body=${encodeURIComponent("Hey, I'm having a really hard time right now. Can you call me or come over?")}`}>
            <span className="c-ic"><Icon name="chat" /></span>
            <span className="grow"><b>Message {contact.name}</b><br /><span className="muted small">Someone you trust · <button className="linkish small" onClick={(e) => { e.preventDefault(); setEditing(true); }}>change</button></span></span>
          </a>
        ) : (
          <div className="c-opt col">
            <span className="row"><span className="c-ic"><Icon name="chat" /></span><b>Message someone you trust</b></span>
            {editing || !contact ? (
              <div className="row wrap">
                <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" />
                <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Phone number" inputMode="tel" />
                <button className="ghost small" onClick={saveContact}>Save</button>
              </div>
            ) : null}
            <span className="muted small">Saved on this phone only.</span>
          </div>
        )}
        <button className="c-opt" onClick={() => { onClose(); nav("/explore/deep-calm"); }}>
          <span className="c-ic"><Icon name="wind" /></span>
          <span className="grow left"><b>Breathe with me for 2 minutes</b><br /><span className="muted small">A slow, guided breathing exercise</span></span>
        </button>
        <p className="small center">If you are in immediate danger, call <a href="tel:112"><b>112</b></a>.</p>
        <button className="linkish" onClick={onClose}>I'm safe for now. Back to Augur</button>
      </div>
    </div>
  );
}
