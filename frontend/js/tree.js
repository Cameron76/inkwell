export function calcNodeStats(node) {
 if (!node.children || node.children.length === 0) {
 return { done: node.done ? 1 : 0, total: 1, pct: node.done ? 100 : 0, completed: Boolean(node.done) };
 }
 let done = 0, total = 0;
 for (const ch of node.children) {
 const st = calcNodeStats(ch);
 done += st.done; total += st.total;
 }
 return { done, total, pct: total ? Math.round((done / total) * 100) : 0, completed: total > 0 && done === total };
 }

 export function syncParentCompletion(node) {
 if (node.children && node.children.length > 0) {
 node.children.forEach(syncParentCompletion);
 node.done = node.children.every(c => c.done);
 }
 }

 export function setSubtreeDone(node, checked) {
 node.done = checked;
 if (node.children && node.children.length > 0) node.children.forEach(c => setSubtreeDone(c, checked));
 }

 export function findNodeById(nodes, id) {
 for (const n of nodes) {
 if (n.id === id) return n;
 if (n.children && n.children.length) {
 const found = findNodeById(n.children, id);
 if (found) return found;
 }
 }
 return null;
 }

 export function deleteNodeById(nodes, id) {
 const idx = nodes.findIndex(n => n.id === id);
 if (idx !== -1) { nodes.splice(idx, 1); return true; }
 for (const n of nodes) if (n.children && n.children.length && deleteNodeById(n.children, id)) return true;
 return false;
 }

 export function setAllExpanded(nodes, expanded) {
 nodes.forEach(n => { n.expanded = expanded; if (n.children && n.children.length) setAllExpanded(n.children, expanded); });
 }

 export function collectAllNodes(nodes, path = [], out = []) {
 nodes.forEach(n => {
 const isLeaf = !n.children || n.children.length === 0;
 out.push({ node: n, path: [...path], isLeaf });
 if (!isLeaf) collectAllNodes(n.children, [...path, n.title], out);
 });
 return out;
 }

export function parseIndentedTasks(text, uid = (p) => `${p}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`) {
 const lines = String(text || '').split('\n').filter(l => l.trim());
 const roots = [], stack = [];
 lines.forEach(line => {
 const indent = line.match(/^(\s*)/)[1].length;
 const node = { id: uid('t'), title: line.trim(), done: false, focusToday: false, expanded: true, children: [] };
 while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
 if (!stack.length) roots.push(node); else stack[stack.length - 1].node.children.push(node);
 stack.push({ indent, node });
 });
 return roots;
 }
