'use client';

import { useState } from 'react';
import { AlertTriangle, ShieldAlert, X } from 'lucide-react';

type Props = {
  open: boolean;
  title: string;
  itemName: string;
  description: string;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => Promise<void> | void;
};

export default function DangerConfirmDialog({open,title,itemName,description,busy=false,onCancel,onConfirm}:Props){
  const [typed,setTyped]=useState('');
  const [acknowledged,setAcknowledged]=useState(false);
  if(!open)return null;
  const ready=typed===itemName&&acknowledged&&!busy;
  return <div className="modal-backdrop danger-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget&&!busy)onCancel();}}>
    <section className="modal-card danger-modal" role="dialog" aria-modal="true" aria-labelledby="danger-title">
      <div className="danger-modal-head"><span className="danger-modal-icon"><ShieldAlert size={22}/></span><button className="icon-button" type="button" aria-label="Close" onClick={onCancel} disabled={busy}><X size={18}/></button></div>
      <p className="eyebrow danger-eyebrow">DANGEROUS ACTION</p>
      <h2 id="danger-title">{title}</h2>
      <p className="danger-description">{description}</p>
      <div className="danger-warning"><AlertTriangle size={17}/><span>This action cannot be undone. Linked academic records are protected and will prevent deletion.</span></div>
      <label className="field danger-confirm-field"><span>Type <strong>{itemName}</strong> to confirm</span><input autoComplete="off" value={typed} onChange={e=>setTyped(e.target.value)} placeholder={itemName}/></label>
      <label className="danger-ack"><input type="checkbox" checked={acknowledged} onChange={e=>setAcknowledged(e.target.checked)}/><span>I understand this is a permanent deletion.</span></label>
      <div className="form-actions danger-actions"><button className="btn btn-ghost" type="button" onClick={onCancel} disabled={busy}>Cancel</button><button className="btn btn-danger" type="button" onClick={()=>void onConfirm()} disabled={!ready}>{busy?'Deleting…':'Delete permanently'}</button></div>
    </section>
  </div>;
}
