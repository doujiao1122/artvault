import { useEffect, useMemo, useState } from "react";
import { Archive, Download, ImagePlus, Palette, Plus, Search, Trash2, Upload, X } from "lucide-react";
import type { Character, ReferenceImage } from "./types";
import { deleteCharacter, exportBackup, getCharacters, importBackup, saveCharacter } from "./storage";
import { extractPalette } from "./color";

const makeId = () => crypto.randomUUID();
const blankCharacter = (): Character => ({ id: makeId(), name: "", species: "", description: "", tags: [], colors: [], images: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() });

export default function App() {
  const [characters, setCharacters] = useState<Character[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<Character | null>(null);
  const [notice, setNotice] = useState("");
  const active = characters.find(c => c.id === selected) ?? null;

  async function refresh() { setCharacters(await getCharacters()); }
  useEffect(() => { void refresh(); }, []);

  const filtered = useMemo(() => characters.filter(c => [c.name, c.species, c.description, ...c.tags].join(" ").toLowerCase().includes(query.toLowerCase())), [characters, query]);

  async function persist(item: Character) {
    const updated = { ...item, updatedAt: new Date().toISOString() };
    await saveCharacter(updated);
    await refresh();
    setSelected(updated.id);
    setEditing(null);
    setNotice("Character saved.");
    window.setTimeout(() => setNotice(""), 2500);
  }

  async function addImages(files: FileList | null) {
    if (!files || !editing) return;
    const additions: ReferenceImage[] = [];
    for (const file of Array.from(files)) {
      if (!file.type.startsWith("image/")) continue;
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });
      additions.push({ id: makeId(), name: file.name, dataUrl, type: file.type, createdAt: new Date().toISOString() });
    }
    setEditing({ ...editing, images: [...editing.images, ...additions] });
  }

  async function paletteFrom(file: File) {
    if (!editing) return;
    try {
      const colors = await extractPalette(file);
      setEditing({ ...editing, colors: [...new Set([...editing.colors, ...colors])].slice(0, 12) });
    } catch { setNotice("Could not read colors from this image."); }
  }

  async function remove(id: string) {
    if (!window.confirm("Delete this character and its stored reference images?")) return;
    await deleteCharacter(id);
    if (selected === id) setSelected(null);
    await refresh();
  }

  async function onImport(file?: File) {
    if (!file) return;
    try { const n = await importBackup(file); await refresh(); setNotice(`Imported ${n} character(s).`); }
    catch (e) { setNotice(e instanceof Error ? e.message : "Import failed."); }
  }

  return <div className="app-shell">
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark"><Archive size={20}/></div><div><strong>ArtVault</strong><small>CREATIVE LIBRARY</small></div></div>
      <button className="primary full" onClick={() => setEditing(blankCharacter())}><Plus size={17}/> New character</button>
      <div className="side-label">LIBRARY <span>{characters.length}</span></div>
      <div className="side-note">Your references, organized.</div>
      <div className="sidebar-bottom">
        <button className="quiet full" onClick={() => void exportBackup()}><Download size={16}/> Export backup</button>
        <label className="quiet full file-button"><Upload size={16}/> Import backup<input type="file" accept="application/json" onChange={e => void onImport(e.target.files?.[0])}/></label>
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
        <div className="image-grid">{editing.images.map(img=><div className="image-tile" key={img.id}><img src={img.dataUrl} alt={img.name}/><span title={img.name}>{img.name}</span><button onClick={()=>setEditing({...editing,images:editing.images.filter(x=>x.id!==img.id)})} aria-label="Remove image"><X size={14}/></button></div>)}</div>
        {editing.images.length > 0 && <button className="text-button" onClick={async()=>{const first=editing.images[0]; const response=await fetch(first.dataUrl); const file=new File([await response.blob()],first.name,{type:first.type}); await paletteFrom(file);}}><Palette size={15}/> Extract colors from first image</button>}
        <div className="section-row"><div><h3>Color palette</h3><p>Click a swatch to copy its hex value.</p></div></div>
        <div className="palette">{editing.colors.map((color,i)=><button key={`${color}-${i}`} style={{background:color}} title={`${color} · click to copy`} onClick={()=>void navigator.clipboard?.writeText(color)}><span>{color}</span><button className="swatch-remove" onClick={e=>{e.stopPropagation();setEditing({...editing,colors:editing.colors.filter((_,j)=>j!==i)})}} aria-label="Remove color">×</button></button>)}
          <label className="color-add" title="Add color"><Plus size={18}/><input type="color" onChange={e=>setEditing({...editing,colors:[...editing.colors,e.target.value]})}/></label></div>
        <div className="editor-footer"><button className="secondary" onClick={()=>setEditing(null)}>Cancel</button><button className="primary" disabled={!editing.name.trim()} onClick={()=>void persist(editing)}>Save character</button></div>
      </section> : active ? <section className="detail panel">
        <div className="panel-heading"><div><div className="eyebrow">CHARACTER PROFILE</div><h2>{active.name}</h2><p>{active.species || "Unspecified type"}</p></div><div className="inline-actions"><button className="secondary" onClick={()=>setEditing(active)}>Edit</button><button className="icon-button danger" onClick={()=>void remove(active.id)} aria-label="Delete"><Trash2/></button></div></div>
        {active.description && <p className="description">{active.description}</p>}
        <div className="tags">{active.tags.map(tag=><span key={tag}>{tag}</span>)}</div>
        <h3>Reference images <span className="muted-count">{active.images.length}</span></h3>
        <div className="detail-images">{active.images.map(img=><figure key={img.id}><img src={img.dataUrl} alt={img.name}/><figcaption>{img.name}</figcaption></figure>)}</div>
        <h3>Color palette</h3><div className="palette detail-palette">{active.colors.map((c,i)=><button key={`${c}-${i}`} style={{background:c}} title="Copy hex" onClick={()=>void navigator.clipboard?.writeText(c)}><span>{c}</span></button>)}</div>
      </section> : <section className="empty-state">
        <div className="empty-icon"><Archive size={28}/></div><h2>{query ? "No matching characters" : "Your creative library starts here"}</h2><p>{query ? "Try another search term." : "Create a character profile, add reference images, and keep every design detail in one place."}</p>
        {!query && <button className="primary" onClick={()=>setEditing(blankCharacter())}><Plus size={17}/> Create your first character</button>}
      </section>}
      {!editing && !active && filtered.length > 0 && <section className="character-grid">{filtered.map(c=><button className="character-card" key={c.id} onClick={()=>setSelected(c.id)}><div className="card-cover">{c.images[0] ? <img src={c.images[0].dataUrl} alt=""/> : <Archive size={25}/>}</div><div className="card-info"><strong>{c.name}</strong><span>{c.species || "Character"}</span><small>{c.images.length} images · {c.tags.length} tags</small></div></button>)}</section>}
      <footer className="footer">ARTVAULT · BUILT FOR CREATORS <span>v0.1.0</span></footer>
    </main>
  </div>;
}