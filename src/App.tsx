import { useEffect, useMemo, useRef, useState } from "react";
import { Archive, ChevronDown, ChevronUp, Download, ImagePlus, Palette, Plus, Search, Star, Trash2, Upload, X } from "lucide-react";
import type { Character, ReferenceImage } from "./types";
import { deleteCharacter, exportBackup, getCharacters, importBackup, previewBackup, saveCharacter } from "./storage";
import type { ConflictStrategy } from "./storage";
import { describeStorageError, processImageFiles } from "./imageUpload";
import { getCoverImage, moveDown, moveUp, removeImage, setImageNote, toggleCover } from "./imageOps";
import { extractPalette } from "./color";
import { searchCharacters } from "./search";

const makeId = () => crypto.randomUUID();
const blankCharacter = (): Character => ({ id: makeId(), name: "", species: "", description: "", tags: [], colors: [], images: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() });

export default function App() {
  const [characters, setCharacters] = useState<Character[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<Character | null>(null);
  const [notice, setNotice] = useState("");
  const [importStrategy, setImportStrategy] = useState<ConflictStrategy>("overwrite");
  const [previewImage, setPreviewImage] = useState<ReferenceImage | null>(null);
  const [noteEditingId, setNoteEditingId] = useState<string | null>(null);
  const noticeTimer = useRef<number | undefined>(undefined);
  const active = characters.find(c => c.id === selected) ?? null;

  // 统一通知:每次新提示先清掉旧定时器,组件卸载时也会清理,避免提示提前消失或残留
  function flash(message: string) {
    setNotice(message);
    if (noticeTimer.current !== undefined) window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice(""), 3000);
  }
  useEffect(() => () => {
    if (noticeTimer.current !== undefined) window.clearTimeout(noticeTimer.current);
  }, []);

  async function refresh() { setCharacters(await getCharacters()); }
  useEffect(() => { void refresh(); }, []);

  const filtered = useMemo(() => searchCharacters(characters, query), [characters, query]);

  async function persist(item: Character) {
    const updated = { ...item, updatedAt: new Date().toISOString() };
    try {
      await saveCharacter(updated);
    } catch (e) {
      flash(describeStorageError(e));
      return;
    }
    await refresh();
    setSelected(updated.id);
    setEditing(null);
    flash("Character saved.");
  }

  async function addImages(files: FileList | null) {
    if (!files || !editing) return;
    const { additions, errors } = await processImageFiles(files, editing.images.length, makeId);
    if (additions.length) setEditing({ ...editing, images: [...editing.images, ...additions] });
    if (errors.length) flash(errors.join(" "));
    else if (additions.length) flash(`Added ${additions.length} image(s).`);
  }

  async function paletteFrom(file: File) {
    if (!editing) return;
    try {
      const colors = await extractPalette(file);
      setEditing({ ...editing, colors: [...new Set([...editing.colors, ...colors])].slice(0, 12) });
    } catch { flash("Could not read colors from this image."); }
  }

  async function remove(id: string) {
    if (!window.confirm("Delete this character and its stored reference images?")) return;
    await deleteCharacter(id);
    if (selected === id) setSelected(null);
    await refresh();
  }

  async function onImport(file?: File) {
    if (!file) return;
    try {
      // 先在写入前预览冲突,让用户明确知道会覆盖哪些角色
      const preview = await previewBackup(file);
      const conflictNote = preview.conflicts.length
        ? `\n\nThis will ${importStrategy === "skip" ? "skip" : importStrategy === "reid" ? "duplicate" : "overwrite"} ${preview.conflicts.length} existing character(s):\n• ${preview.conflicts.slice(0, 8).join("\n• ")}${preview.conflicts.length > 8 ? "\n• ..." : ""}`
        : "\n\nNo conflicting characters.";
      const labels: Record<ConflictStrategy, string> = { overwrite: "Overwrite", skip: "Skip duplicates", reid: "Keep both (new ID)" };
      if (!window.confirm(`Backup: ${preview.total} character(s) (v${preview.schemaVersion}).${conflictNote}\n\nConflict rule: ${labels[importStrategy]}\n\nContinue?`)) return;
      const result = await importBackup(file, importStrategy);
      await refresh();
      flash(`Imported ${result.total}: ${result.added} added, ${result.overwritten} overwritten, ${result.skipped} skipped.`);
    } catch (e) {
      flash(e instanceof Error ? e.message : "Import failed.");
    }
  }

  return <div className="app-shell">
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark"><Archive size={20}/></div><div><strong>ArtVault</strong><small>CREATIVE LIBRARY</small></div></div>
      <button className="primary full" onClick={() => setEditing(blankCharacter())}><Plus size={17}/> New character</button>
      <div className="side-label">LIBRARY <span>{characters.length}</span></div>
      <div className="side-note">Your references, organized.</div>
      <div className="sidebar-bottom">
        <button className="quiet full" onClick={() => void exportBackup()}><Download size={16}/> Export backup</button>
        <label className="conflict-label" htmlFor="conflict-strategy">On import conflict</label>
        <select id="conflict-strategy" className="conflict-select" value={importStrategy} onChange={e => setImportStrategy(e.target.value as ConflictStrategy)}>
          <option value="overwrite">Overwrite existing</option>
          <option value="skip">Skip duplicates</option>
          <option value="reid">Keep both (new ID)</option>
        </select>
        <label className="quiet full file-button"><Upload size={16}/> Import backup<input type="file" accept="application/json,.json" onChange={e => { void onImport(e.target.files?.[0]); e.target.value = ""; }}/></label>
        <small>Local-first · Your files stay on this device</small>
      </div>
    </aside>

    <main className="main">
      <header className="topbar"><div><div className="eyebrow">YOUR CREATIVE SPACE</div><h1>Character library</h1></div><div className="top-actions"><div className="search"><Search size={17}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search characters, tags..."/></div><button className="primary" onClick={() => setEditing(blankCharacter())}><Plus size={17}/> Add character</button></div></header>
      {notice && <div className="notice">{notice}</div>}
      {editing ? <section className="editor panel">
        <div className="panel-heading"><div><div className="eyebrow">CHARACTER DETAILS</div><h2>{editing.name || "New character"}</h2></div><button className="icon-button" onClick={() => setEditing(null)} aria-label="Close"><X/></button></div>
        <div className="form-grid">
          <label>Name<input autoFocus value={editing.name} onChange={e => setEditing({...editing, name:e.target.value})} placeholder="e.g. Moonlight"/></label>
          <label>Species / type<input value={editing.species} onChange={e => setEditing({...editing, species:e.target.value})} placeholder="Wolf, dragon, original species..."/></label>
          <label className="wide">Description<textarea rows={3} value={editing.description} onChange={e => setEditing({...editing, description:e.target.value})} placeholder="Personality, design notes, important details..."/></label>
          <label className="wide">Tags<input value={editing.tags.join(", ")} onChange={e => setEditing({...editing, tags:e.target.value.split(",").map(t=>t.trim()).filter(Boolean)})} placeholder="main-OC, blue-eyes, reference"/></label>
        </div>
        <div className="section-row"><div><h3>Reference images</h3><p>Upload turnarounds, sketches, palettes and details.</p></div><label className="secondary file-button"><ImagePlus size={16}/> Add images<input type="file" accept="image/*" multiple onChange={e => void addImages(e.target.files)}/></label></div>
        <div className="image-grid">{editing.images.map((img, i) => {
          const isCover = getCoverImage(editing)?.id === img.id;
          return <div className={`image-tile${isCover ? " is-cover" : ""}`} key={img.id}>
            <button className="image-preview-trigger" onClick={() => setPreviewImage(img)} aria-label={`Preview ${img.name}`}><img src={img.dataUrl} alt={img.note || img.name}/></button>
            {isCover && <span className="cover-badge" title="Cover image"><Star size={12} fill="currentColor"/> Cover</span>}
            <div className="image-tile-meta">
              <span className="image-name" title={img.name}>{img.name}</span>
              <div className="tile-tools">
                <button onClick={()=>setEditing(toggleCover(editing, img.id))} aria-label={isCover ? "Unset cover" : "Set as cover"} title="Set as cover" className={isCover ? "active" : ""}><Star size={13}/></button>
                <button onClick={()=>setEditing({...editing, images: moveUp(editing.images, img.id)})} disabled={i === 0} aria-label="Move up" title="Move up"><ChevronUp size={14}/></button>
                <button onClick={()=>setEditing({...editing, images: moveDown(editing.images, img.id)})} disabled={i === editing.images.length - 1} aria-label="Move down" title="Move down"><ChevronDown size={14}/></button>
                <button onClick={()=>setEditing(removeImage(editing, img.id))} aria-label="Remove image" className="tile-remove"><Trash2 size={13}/></button>
              </div>
              {noteEditingId === img.id ? (
                <input className="image-note-input" autoFocus value={img.note ?? ""} placeholder="Add a note..." aria-label="Image note"
                  onChange={e => setEditing({...editing, images: setImageNote(editing.images, img.id, e.target.value)})}
                  onBlur={() => setNoteEditingId(null)} onKeyDown={e => { if (e.key === "Enter") setNoteEditingId(null); }} />
              ) : (
                <button className="image-note" onClick={() => setNoteEditingId(img.id)}>{img.note || "+ note"}</button>
              )}
            </div>
          </div>;
        })}</div>
        {editing.images.length > 0 && <button className="text-button" onClick={async()=>{const source=getCoverImage(editing)!; const response=await fetch(source.dataUrl); const file=new File([await response.blob()],source.name,{type:source.type}); await paletteFrom(file);}}><Palette size={15}/> Extract colors from cover image</button>}
        <div className="section-row"><div><h3>Color palette</h3><p>Click a swatch to copy its hex value.</p></div></div>
        <div className="palette">{editing.colors.map((color,i)=><button key={`${color}-${i}`} style={{background:color}} title={`${color} · click to copy`} onClick={()=>void navigator.clipboard?.writeText(color)}><span>{color}</span><button className="swatch-remove" onClick={e=>{e.stopPropagation();setEditing({...editing,colors:editing.colors.filter((_,j)=>j!==i)})}} aria-label="Remove color">×</button></button>)}
          <label className="color-add" title="Add color"><Plus size={18}/><input type="color" onChange={e=>setEditing({...editing,colors:[...editing.colors,e.target.value]})}/></label></div>
        <div className="editor-footer"><button className="secondary" onClick={()=>setEditing(null)}>Cancel</button><button className="primary" disabled={!editing.name.trim()} onClick={()=>void persist(editing)}>Save character</button></div>
      </section> : active ? <section className="detail panel">
        <div className="panel-heading"><div><div className="eyebrow">CHARACTER PROFILE</div><h2>{active.name}</h2><p>{active.species || "Unspecified type"}</p></div><div className="inline-actions"><button className="secondary" onClick={()=>setEditing(active)}>Edit</button><button className="icon-button danger" onClick={()=>void remove(active.id)} aria-label="Delete"><Trash2/></button></div></div>
        {active.description && <p className="description">{active.description}</p>}
        <div className="tags">{active.tags.map(tag=><span key={tag}>{tag}</span>)}</div>
        <h3>Reference images <span className="muted-count">{active.images.length}</span></h3>
        <div className="detail-images">{active.images.map(img=><figure key={img.id}>
          <button className="image-preview-trigger" onClick={() => setPreviewImage(img)} aria-label={`Preview ${img.name}`}>
            <img src={img.dataUrl} alt={img.note || img.name}/>
            {getCoverImage(active)?.id === img.id && <span className="cover-badge"><Star size={12} fill="currentColor"/> Cover</span>}
          </button>
          <figcaption>{img.name}{img.note && <small>{img.note}</small>}</figcaption>
        </figure>)}</div>
        <h3>Color palette</h3><div className="palette detail-palette">{active.colors.map((c,i)=><button key={`${c}-${i}`} style={{background:c}} title="Copy hex" onClick={()=>void navigator.clipboard?.writeText(c)}><span>{c}</span></button>)}</div>
      </section> : <section className="empty-state">
        <div className="empty-icon"><Archive size={28}/></div><h2>{query ? "No matching characters" : "Your creative library starts here"}</h2><p>{query ? "Try another search term." : "Create a character profile, add reference images, and keep every design detail in one place."}</p>
        {!query && <button className="primary" onClick={()=>setEditing(blankCharacter())}><Plus size={17}/> Create your first character</button>}
      </section>}
      {!editing && !active && filtered.length > 0 && <section className="character-grid">{filtered.map(c=><button className="character-card" key={c.id} onClick={()=>setSelected(c.id)}><div className="card-cover">{getCoverImage(c) ? <img src={getCoverImage(c)!.dataUrl} alt=""/> : <Archive size={25}/>}</div><div className="card-info"><strong>{c.name}</strong><span>{c.species || "Character"}</span><small>{c.images.length} images · {c.tags.length} tags</small></div></button>)}</section>}
      <footer className="footer">ARTVAULT · BUILT FOR CREATORS <span>v0.1.0</span></footer>
    </main>

    {previewImage && <div className="lightbox" onClick={() => setPreviewImage(null)} role="presentation">
      <div className="lightbox-inner" onClick={e => e.stopPropagation()}>
        <div className="lightbox-head"><span>{previewImage.name}</span><button className="icon-button" onClick={() => setPreviewImage(null)} aria-label="Close preview"><X/></button></div>
        <img src={previewImage.dataUrl} alt={previewImage.name}/>
        {previewImage.note && <p className="lightbox-note">{previewImage.note}</p>}
      </div>
    </div>}
  </div>;
}