import { useEffect, useState } from "react";
import { CheckCircle2, FileUp, ShieldCheck } from "lucide-react";
import { apiFetch, API_BASE_URL } from "../../services/api";

const DOCS = [
  { type: "profile-photo", key: "profilePhoto", title: "Profile photo", help: "A clear photo of your face. JPG, PNG or WebP, up to 5 MB.", accept: "image/jpeg,image/png,image/webp" },
  { type: "identity-document", key: "identityDocument", title: "Identity document", help: "Government ID for admin verification. JPG, PNG, WebP or PDF, up to 5 MB. Only you and admin can view it.", accept: "image/jpeg,image/png,image/webp,application/pdf" },
];

export default function DocumentsPanel({ documents: initialDocuments, verificationStatus }) {
  const [overrides, setOverrides] = useState({});
  const documents = { ...(initialDocuments || {}), ...overrides };
  const [previews, setPreviews] = useState({});
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");


  const loadPreview = async (doc) => {
    try {
      const token = localStorage.getItem("nexserve_token");
      const response = await fetch(`${API_BASE_URL}/workers/documents/${doc.type}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!response.ok) return;
      const blob = await response.blob();
      if (blob.type.startsWith("image/")) {
        setPreviews((current) => ({ ...current, [doc.key]: URL.createObjectURL(blob) }));
      }
    } catch { /* preview is optional */ }
  };

  useEffect(() => {
    DOCS.forEach((doc) => { if (documents?.[doc.key]?.uploaded) loadPreview(doc); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [documents?.profilePhoto?.uploadedAt, documents?.identityDocument?.uploadedAt]);

  const upload = async (doc, file) => {
    if (!file) return;
    setBusy(doc.type); setError(""); setNotice("");
    try {
      const form = new FormData();
      form.append("file", file);
      const data = await apiFetch(`/workers/documents/${doc.type}`, { method: "POST", body: form });
      setOverrides((current) => ({ ...current, [doc.key]: data.document }));
      setNotice(`${doc.title} uploaded successfully.`);
    } catch (err) { setError(err.message || "Upload failed. Please try again."); }
    finally { setBusy(""); }
  };

  return (
    <section aria-label="Verification documents">
      <h2><ShieldCheck size={20} /> Verification documents</h2>
      <p>Verification status: <strong>{verificationStatus || "pending"}</strong>. Only approved workers receive jobs.</p>
      {error && <p className="nx-banner nx-banner-err" role="alert">{error}</p>}
      {notice && <p className="nx-banner nx-banner-ok" role="status">{notice}</p>}
      {DOCS.map((doc) => {
        const meta = documents?.[doc.key];
        return (
          <article className="nx-doc-card" key={doc.type}>
            <h3>{doc.title} {meta?.uploaded && <CheckCircle2 size={17} aria-label="Uploaded" />}</h3>
            <p>{doc.help}</p>
            {previews[doc.key] && <img className="nx-doc-preview" src={previews[doc.key]} alt={`${doc.title} preview`} />}
            <p>{meta?.uploaded ? `Uploaded ${new Date(meta.uploadedAt).toLocaleDateString()}` : "Not uploaded yet."}</p>
            <label className="nx-btn nx-btn-primary">
              <FileUp size={17} /> {busy === doc.type ? "Uploading…" : meta?.uploaded ? "Replace file" : "Upload file"}
              <input type="file" accept={doc.accept} hidden disabled={busy === doc.type}
                onChange={(event) => upload(doc, event.target.files?.[0])} />
            </label>
          </article>
        );
      })}
    </section>
  );
}
