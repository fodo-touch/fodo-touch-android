/** Menghubungkan editor dengan penyimpanan proyek. */
import { putProject, getProject, deleteProject, listProjects } from './storage.js';
import { packState, unpackState } from './serialize.js';
import { renderDocument } from './export.js';
import { toast } from './ui.js';
import { uid } from './utils.js';

const THUMB = 240;

export function createProjects({ editor, onChange, onSaved }) {
  const { store } = editor;
  let id = null; // proyek tersimpan yang sedang dibuka
  let session = 0; // naik setiap dokumen diganti
  let saving = null;
  let persisted = false;

  const unsaved = () => !!store.state && (!id || store.dirty);

  async function write() {
    const mine = session;
    const { state, name } = store;
    const projectId = id || `${uid()}${Math.random().toString(36).slice(2, 7)}`;
    const k = Math.min(1, THUMB / Math.max(state.width, state.height));
    const thumb = renderDocument(state, Math.round(state.width * k), Math.round(state.height * k)).toDataURL();
    const data = { state: await packState(state) };
    await putProject({ id: projectId, name, width: state.width, height: state.height, updatedAt: Date.now(), thumb }, data);
    if (mine === session) {
      id = projectId;
      store.markSaved(state, name);
      onSaved?.();
    }
  }

  return {
    list: listProjects,
    unsaved,
    get currentId() { return id; },

    /** Dipanggil setelah dokumen baru/gambar dibuka. */
    detach() { id = null; session++; onChange(); },

    /** Mengembalikan true bila tersimpan. */
    save() {
      if (!store.state) return Promise.resolve(false);
      if (saving) return saving;
      toast('Menyimpan…');
      // meminta browser tidak menghapus data saat ruang menipis
      if (!persisted) { persisted = true; navigator.storage?.persist?.().catch(() => {}); }
      saving = write()
        .then(() => { toast('Proyek disimpan'); return true; })
        .catch((error) => {
          toast(error?.name === 'QuotaExceededError' ? 'Penyimpanan browser penuh. Hapus proyek lama.' : 'Gagal menyimpan proyek');
          return false;
        })
        .finally(() => { saving = null; onChange(); });
      return saving;
    },

    async open(meta) {
      try {
        const record = await getProject(meta.id);
        const state = await unpackState(record.state);
        editor.openProject(meta.name, state);
        id = meta.id;
        session++;
        onChange();
        return true;
      } catch {
        toast('Proyek tidak bisa dibuka');
        return false;
      }
    },

    async remove(projectId) {
      await deleteProject(projectId);
      if (projectId === id) {
        id = null;
        session++;
        store.markUnsaved();
      }
      onChange();
    },
  };
}
