// Main page: members, past chats and messages.
if (!sessionStorage.getItem(CONFIG.TOKEN_KEY)) location.href = "login.html";

const $ = (id) => document.getElementById(id);
let members = [];
let selectedMember = null;
let selectedChat = null;
let selectedFile = null;

function createElement(tag, text, className = "") {
  const element = document.createElement(tag);
  element.textContent = text;   // textContent keeps user input safe
  element.className = className;
  return element;
}

function showError(text) {
  $("chatError").textContent = text;
  $("chatError").hidden = !text;
}

function selectMember(member) {
  selectedMember = member;
  selectedChat = member?.chats[0] || null;
  setFile(null);
  render();
}

function renderMembers() {
  $("memberList").replaceChildren(...members.map((member) => {
    const row = createElement("div", "", "row");
    const name = createElement("button", `${member.name} (${member.relation})`, "grow" + (member === selectedMember ? " selected" : ""));
    name.onclick = () => selectMember(member);
    const remove = createElement("button", "Delete");
    remove.onclick = () => deleteMember(member);
    row.append(name, remove);
    return row;
  }));
}

function renderHistory() {
  const items = [];
  let lastDate = "";
  (selectedMember?.chats || []).forEach((chat) => {
    if (chat.date !== lastDate) items.push(createElement("h3", (lastDate = chat.date)));
    const button = createElement("button", chat.title, chat === selectedChat ? "selected" : "");
    button.onclick = () => { selectedChat = chat; render(); };
    items.push(button);
  });
  $("historyList").replaceChildren(...items);
}

function renderChat() {
  $("chatTitle").textContent = selectedMember ? "Chatting for " + selectedMember.name : "Add a member to start";
  const messages = selectedChat?.messages || [];
  $("messages").replaceChildren(...messages.map((m) => createElement("div", m.text, "message " + m.sender)));
  $("messages").scrollTop = $("messages").scrollHeight;
}

function render() {
  renderMembers();
  renderHistory();
  renderChat();
}

async function deleteMember(member) {
  if (!confirm(`Delete ${member.name} and all their chats?`)) return;
  try {
    await api.deleteMember(member.id);
    members = members.filter((m) => m !== member);
    selectMember(members[0] || null);
  } catch (error) {
    showError("Could not delete the member. Try again.");
  }
}

function setFile(file) {
  selectedFile = file;
  $("fileInfo").hidden = !file;
  $("fileName").textContent = file ? file.name : "";
  if (!file) $("fileInput").value = "";
}

$("fileInput").accept = CONFIG.FILE_TYPES;
$("fileButton").onclick = () => $("fileInput").click();
$("removeFileButton").onclick = () => setFile(null);
$("fileInput").onchange = () => {
  const file = $("fileInput").files[0];
  const tooBig = file && file.size > CONFIG.MAX_FILE_MB * 1024 * 1024;
  showError(tooBig ? `File must be under ${CONFIG.MAX_FILE_MB} MB.` : "");
  setFile(tooBig ? null : file);
};

$("chatForm").onsubmit = async (event) => {
  event.preventDefault();
  const text = $("messageInput").value.trim();
  const file = selectedFile;
  const member = selectedMember;
  if (!member) return showError("Add a family member first.");
  if (!text && !file) return showError("Type a question or attach a file.");
  showError("");

  if (!selectedChat) {
    selectedChat = { id: null, date: "Today", title: (text || file.name).slice(0, 30), messages: [] };
    member.chats.unshift(selectedChat);
  }
  const chat = selectedChat;
  chat.messages.push({ sender: "user", text: [text, file && "📎 " + file.name].filter(Boolean).join(" ") });
  $("messageInput").value = "";
  setFile(null);
  render();

  try {
    const result = await api.sendMessage({
      memberId: member.id, chatId: chat.id, message: text,
      language: $("language").value, city: $("city").value, file
    });
    chat.id = result.chatId;
    chat.messages.push({ sender: "bot", text: result.reply });
    renderChat();
  } catch (error) {
    showError("Could not send your message. Try again.");
  }
};

$("newChatButton").onclick = () => { selectedChat = null; render(); $("messageInput").focus(); };
$("addMemberButton").onclick = () => { $("memberForm").hidden = !$("memberForm").hidden; };
$("memberForm").onsubmit = async (event) => {
  event.preventDefault();
  try {
    const member = await api.addMember({
      name: $("memberName").value.trim(),
      age: $("memberAge").value,
      relation: $("memberRelation").value
    });
    members.push(member);
    $("memberForm").reset();
    $("memberForm").hidden = true;
    selectMember(member);
  } catch (error) {
    showError("Could not save the member. Try again.");
  }
};

$("micButton").onclick = () => {
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Recognition) return showError("Voice input is not supported in this browser.");
  const recognition = new Recognition();
  recognition.lang = $("language").value + "-IN";
  recognition.onresult = (event) => { $("messageInput").value = event.results[0][0].transcript; };
  recognition.onerror = () => showError("Could not hear you. Try again.");
  recognition.start();
};

$("logoutButton").onclick = () => {
  sessionStorage.removeItem(CONFIG.TOKEN_KEY);
  location.href = "login.html";
};

api.getMembers()
  .then((data) => { members = data; selectMember(members[0] || null); })
  .catch(() => showError("Could not load your family members."));
