// The plugin library: groups saved for reuse, kept in this browser (localStorage).
// A plugin is what Graph.snapshotGroup returns: { name, nodes, links, exposed }, ids
// and positions relative to the group, so Graph.insertPlugin can place copies anywhere.
const KEY = 'patchwerk.plugins.v1';

export class PluginLibrary extends EventTarget {
  constructor(storage = globalThis.localStorage) {
    super();
    this.storage = storage;
  }

  list() {
    try { return JSON.parse(this.storage.getItem(KEY) || '[]'); } catch { return []; }
  }

  write(list) {
    this.storage.setItem(KEY, JSON.stringify(list));
    this.dispatchEvent(new CustomEvent('change'));
  }

  // Saving under a name that exists replaces that plugin. Returns true when it replaced one.
  save(plugin) {
    const list = this.list();
    const i = list.findIndex((p) => p.name === plugin.name);
    const entry = { ...plugin, saved: new Date().toISOString() };
    if (i >= 0) list[i] = entry;
    else list.push(entry);
    this.write(list);
    return i >= 0;
  }

  remove(name) {
    this.write(this.list().filter((p) => p.name !== name));
  }

  // A file to share; import takes one plugin or a list of them.
  exportJSON() { return JSON.stringify({ patchwerkPlugins: 1, plugins: this.list() }, null, 2); }

  importJSON(text) {
    const data = JSON.parse(text);
    const incoming = Array.isArray(data) ? data : data.plugins ?? [data];
    const ok = incoming.filter((p) => p && typeof p.name === 'string' && Array.isArray(p.nodes) && Array.isArray(p.links));
    for (const p of ok) this.save(p);
    return ok.length;
  }

  // What the add menu lists, one entry per plugin.
  menuItems() {
    return this.list().map((p) => ({
      type: `plugin:${p.name}`,
      title: p.name,
      category: 'plugin',
      description: `${p.nodes.length} nodes: ${[...new Set(p.nodes.map((n) => n.type))].slice(0, 5).join(', ')}`,
      tags: ['plugin', 'group', 'mine', 'saved', ...p.nodes.map((n) => n.type)],
      plugin: p,
    }));
  }
}
