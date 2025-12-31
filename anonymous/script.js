// Gestion simple du forum avec stockage local et lecture vocale

// Clés localStorage
const STORAGE_USERS = 'anon_forum_users';
const STORAGE_CURRENT = 'anon_forum_current';
const STORAGE_GROUPS = 'anon_forum_groups';
const STORAGE_MESSAGES = 'anon_forum_messages';

// clé remember
const STORAGE_REMEMBER = 'anon_forum_remember';
const STORAGE_THEME = 'anon_forum_theme';

// Utilitaires
async function hashPassword(password) {
	const enc = new TextEncoder().encode(password);
	const buf = await crypto.subtle.digest('SHA-256', enc);
	return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2,'0')).join('');
}

function escapeHTML(str) {
	return String(str).replace(/[&<>"']/g, (m) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":"&#39;"}[m]));
}

// Utilitaires stockage
function getUsers() {
	const raw = localStorage.getItem(STORAGE_USERS);
	try { return raw ? JSON.parse(raw) : []; } catch { return []; }
}
function saveUsers(users) { localStorage.setItem(STORAGE_USERS, JSON.stringify(users)); }

function getGroups() {
	const raw = localStorage.getItem(STORAGE_GROUPS);
	try { return raw ? JSON.parse(raw) : []; } catch { return []; }
}
function saveGroups(g) { localStorage.setItem(STORAGE_GROUPS, JSON.stringify(g)); }

function getCurrentUser() { return localStorage.getItem(STORAGE_CURRENT); }
function setCurrentUser(username) { if (username) localStorage.setItem(STORAGE_CURRENT, username); else localStorage.removeItem(STORAGE_CURRENT); }

// Chargement initial
document.addEventListener('DOMContentLoaded', () => {
	const u = getCurrentUser();
	if (u) showForum(u);
	else document.getElementById('forum').classList.add('hidden');
	renderAll();
	window.addEventListener('storage', (e) => {
		if ([STORAGE_MESSAGES, STORAGE_USERS, STORAGE_GROUPS, STORAGE_CURRENT].includes(e.key)) renderAll();
	});
	document.getElementById('messageInput').addEventListener('keydown', (ev) => {
		if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) sendMessage();
	});
	const remembered = localStorage.getItem(STORAGE_REMEMBER);
	if (remembered) {
		const inp = document.getElementById('usernameInput');
		if (inp) { inp.value = remembered; document.getElementById('rememberCheckbox').checked = true; }
	}
	// cacher erreur quand l'utilisateur tape
	['usernameInput','passwordInput'].forEach(id=>{
		const el = document.getElementById(id);
		if (el) el.addEventListener('input', ()=> document.getElementById('loginError').classList.add('hidden'));
	});
	// appliquer thème stocké
	const t = localStorage.getItem(STORAGE_THEME) || 'light';
	applyTheme(t);
	// bouton thème
	const themeBtn = document.getElementById('themeToggle');
	if (themeBtn) themeBtn.textContent = (t === 'dark') ? '☀️' : '🌙';
	// recherche
	const search = document.getElementById('searchInput');
	if (search) {
		search.addEventListener('input', (e) => {
			SEARCH_QUERY = (e.target.value || '').toLowerCase().trim();
			renderMessages();
		});
	}
});

// thème
function applyTheme(mode) {
	if (mode === 'dark') document.body.classList.add('dark');
	else document.body.classList.remove('dark');
	localStorage.setItem(STORAGE_THEME, mode);
}
function toggleTheme() {
	const isDark = document.body.classList.toggle('dark');
	localStorage.setItem(STORAGE_THEME, isDark ? 'dark' : 'light');
	const btn = document.getElementById('themeToggle');
	if (btn) btn.textContent = isDark ? '☀️' : '🌙';
}

// Auth
async function registerUser() {
	const username = document.getElementById('usernameInput').value.trim();
	const password = document.getElementById('passwordInput').value;
	if (!username || !password) return showLoginError('Pseudo et mot de passe requis');
	const users = getUsers();
	if (users.some(u => u.username === username)) return showLoginError('Pseudo déjà pris');
	const passHash = await hashPassword(password);
	users.push({ username, passHash, friends: [] });
	saveUsers(users);
	alert('Inscription réussie. Vous pouvez maintenant vous connecter.');
}

async function loginUser() {
	const username = document.getElementById('usernameInput').value.trim();
	const password = document.getElementById('passwordInput').value;
	if (!username || !password) return showLoginError('Pseudo et mot de passe requis');
	const users = getUsers();
	const user = users.find(u => u.username === username);
	if (!user) return showLoginError('Utilisateur introuvable');
	const passHash = await hashPassword(password);
	if (passHash !== user.passHash) return showLoginError('Mot de passe incorrect');
	setCurrentUser(username);
	// enregistrer préférence "se souvenir"
	setRemember(username, document.getElementById('rememberCheckbox').checked);
	showForum(username);
	renderAll();
}

function logout() {
	setCurrentUser(null);
	location.reload();
}

function showForum(username) {
	document.getElementById('usernameBox').classList.add('hidden');
	document.getElementById('forum').classList.remove('hidden');
	document.getElementById('displayUsername').textContent = 'Vous: ' + username;
	updateRecipientOptions();
}

// Amis
function addFriend() {
	const target = document.getElementById('friendInput').value.trim();
	const me = getCurrentUser();
	if (!me) return alert('Connectez-vous');
	if (!target || target === me) return alert('Pseudo invalide');
	const users = getUsers();
	const meObj = users.find(u => u.username === me);
	const targetObj = users.find(u => u.username === target);
	if (!targetObj) return alert('Utilisateur introuvable');
	if (!meObj.friends.includes(target)) meObj.friends.push(target);
	if (!targetObj.friends.includes(me)) targetObj.friends.push(me);
	saveUsers(users);
	document.getElementById('friendInput').value = '';
	renderAll();
}

// Groupes
function createGroup() {
	const name = document.getElementById('groupNameInput').value.trim();
	const membersInput = document.getElementById('groupMembersInput').value.trim();
	const me = getCurrentUser();
	if (!me) return alert('Connectez-vous');
	if (!name) return alert('Nom du groupe requis');
	const members = membersInput ? membersInput.split(',').map(s=>s.trim()).filter(Boolean) : [];
	if (!members.includes(me)) members.push(me);
	const users = getUsers();
	const unknown = members.filter(m => !users.some(u=>u.username===m));
	if (unknown.length) return alert('Utilisateurs introuvables: ' + unknown.join(', '));
	const groups = getGroups();
	const id = Date.now() + Math.random();
	groups.push({ id, name, members });
	saveGroups(groups);
	document.getElementById('groupNameInput').value = '';
	document.getElementById('groupMembersInput').value = '';
	renderAll();
}

// Messages
function getMessages() {
	const raw = localStorage.getItem(STORAGE_MESSAGES);
	try { return raw ? JSON.parse(raw) : []; } catch { return []; }
}
function saveMessages(arr) { localStorage.setItem(STORAGE_MESSAGES, JSON.stringify(arr)); }

let SEARCH_QUERY = '';

function sendMessage() {
	const txtEl = document.getElementById('messageInput');
	const text = txtEl.value.trim();
	if (!text) return;
	const user = getCurrentUser();
	if (!user) return alert('Connectez-vous');
	const recipientVal = document.getElementById('recipientSelect').value || 'all';
	let msg = { id: Date.now() + Math.random(), user, text, ts: Date.now() };
	if (recipientVal === 'all') {
		msg.recipient = { type: 'all' };
	} else if (recipientVal.startsWith('user:')) {
		msg.recipient = { type: 'user', target: recipientVal.slice(5) };
	} else if (recipientVal.startsWith('group:')) {
		msg.recipient = { type: 'group', target: recipientVal.slice(6) };
	}
	const messages = getMessages();
	messages.push(msg);
	saveMessages(messages);
	txtEl.value = '';
	renderMessages();
	txtEl.focus();
	window.dispatchEvent(new Event('storage'));
}

// Renders
function updateRecipientOptions() {
	const sel = document.getElementById('recipientSelect');
	sel.innerHTML = '';
	const optAll = document.createElement('option');
	optAll.value = 'all'; optAll.textContent = 'Public (tout le monde)';
	sel.appendChild(optAll);
	const users = getUsers();
	const me = getCurrentUser();
	// amis
	const meObj = users.find(u=>u.username===me) || {friends:[]};
	meObj.friends.forEach(f => {
		const o = document.createElement('option');
		o.value = 'user:' + f;
		o.textContent = 'Utilisateur: ' + f;
		sel.appendChild(o);
	});
	// groupes
	const groups = getGroups();
	groups.forEach(g => {
		if (g.members.includes(me)) {
			const o = document.createElement('option');
			o.value = 'group:' + g.id;
			o.textContent = 'Groupe: ' + g.name;
			sel.appendChild(o);
		}
	});
	renderFriendsList();
	renderGroupsList();
}

function renderFriendsList() {
	const el = document.getElementById('friendsList');
	const me = getCurrentUser();
	if (!me) { el.textContent = ''; return; }
	const users = getUsers();
	const meObj = users.find(u=>u.username===me) || {friends:[]};
	el.textContent = meObj.friends.join(', ') || '—';
}

function renderGroupsList() {
	const el = document.getElementById('groupsList');
	const me = getCurrentUser();
	const groups = getGroups().filter(g => g.members.includes(me));
	el.innerHTML = groups.map(g => `${escapeHTML(g.name)} (${g.members.length})`).join(' • ') || '—';
}

function isMessageVisible(msg) {
	const me = getCurrentUser();
	if (!me) return false;
	if (!msg.recipient || msg.recipient.type === 'all') return true;
	if (msg.recipient.type === 'user') return (msg.user === me || msg.recipient.target === me);
	if (msg.recipient.type === 'group') {
		const groups = getGroups();
		const g = groups.find(x=>String(x.id) === String(msg.recipient.target));
		return g && g.members.includes(me);
	}
	return false;
}

function renderMessages() {
	const container = document.getElementById('messages');
	container.innerHTML = '';
	const all = getMessages().slice().reverse();
	let visible = all.filter(isMessageVisible);
	if (SEARCH_QUERY) {
		visible = visible.filter(m => {
			const g = (m.user || '') + ' ' + (m.text || '') + ' ' + ((m.recipient && m.recipient.type==='group') ? (getGroups().find(x=>String(x.id)===String(m.recipient.target)) || {}).name : '');
			return g.toLowerCase().includes(SEARCH_QUERY);
		});
	}
	if (visible.length === 0) {
		container.innerHTML = '<div class="empty">Aucun message</div>';
		return;
	}
	visible.forEach(msg => {
		const div = document.createElement('div');
		// Déterminer classes selon le type de message
		let cls = 'message';
		if (msg.recipient && msg.recipient.type === 'user') cls += ' private';
		else if (msg.recipient && msg.recipient.type === 'group') cls += ' group';
		else cls += ' public';
		const me = getCurrentUser();
		if (msg.user === me) cls += ' mine';
		div.className = cls;

		// data pour style / débogage
		div.dataset.id = msg.id;
		div.dataset.user = msg.user;
		div.dataset.recipientType = msg.recipient ? msg.recipient.type : 'all';

		const time = new Date(msg.ts).toLocaleString();
		let targetLabel = 'Public';
		if (msg.recipient && msg.recipient.type === 'user') targetLabel = 'Privé → ' + escapeHTML(msg.recipient.target);
		if (msg.recipient && msg.recipient.type === 'group') {
			const g = getGroups().find(x => String(x.id) === String(msg.recipient.target));
			targetLabel = 'Groupe → ' + (g ? escapeHTML(g.name) : 'groupe');
		}

		// affichage avec avatar et corps du message
		div.innerHTML = `
			<div class="avatar">${escapeHTML((msg.user && msg.user.charAt(0)) ? msg.user.charAt(0).toUpperCase() : '?')}</div>
			<div class="body">
				<div class="meta"><strong>${escapeHTML(msg.user)}</strong> • <span class="time">${time}</span> • <em>${escapeHTML(targetLabel)}</em></div>
				<div class="text">${escapeHTML(msg.text)}</div>
				<div class="actions">
					<button onclick="readMessage('${msg.id}')">Écouter</button>
				</div>
			</div>
		`;
		container.appendChild(div);
	});
}

// Lecture vocale (respecte visibilité)
function speak(text, onend) {
	if (!window.speechSynthesis) return alert('Synthèse vocale non disponible');
	const ut = new SpeechSynthesisUtterance(text);
	ut.lang = 'fr-FR';
	ut.onend = onend;
	window.speechSynthesis.cancel();
	window.speechSynthesis.speak(ut);
}

function readMessage(id) {
	const messages = getMessages();
	const msg = messages.find(m => String(m.id) === String(id));
	if (!msg) return;
	if (!isMessageVisible(msg)) return alert('Message non accessible');
	speak(`${msg.user} a dit : ${msg.text}`);
}

function readAllMessages() {
	const messages = getMessages().slice().filter(isMessageVisible).sort((a,b)=>a.ts-b.ts);
	if (messages.length === 0) return;
	let i = 0;
	function next() {
		if (i >= messages.length) return;
		const m = messages[i++];
		speak(`${m.user} a dit : ${m.text}`, next);
	}
	next();
}

// rendu global
function renderAll() {
	updateRecipientOptions();
	renderMessages();
}

// toggle mot de passe
function togglePasswordVisibility() {
	const p = document.getElementById('passwordInput');
	const btn = document.getElementById('togglePwd');
	if (!p || !btn) return;
	if (p.type === 'password') { p.type = 'text'; btn.textContent = 'Cacher'; }
	else { p.type = 'password'; btn.textContent = 'Afficher'; }
}

// gérer "se souvenir"
function setRemember(username, remember) {
	if (remember) localStorage.setItem(STORAGE_REMEMBER, username);
	else localStorage.removeItem(STORAGE_REMEMBER);
}

function showLoginError(msg) {
	const el = document.getElementById('loginError');
	if (!el) return alert(msg);
	el.textContent = msg;
	el.classList.remove('hidden');
}
