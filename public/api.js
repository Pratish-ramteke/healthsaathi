// The only file that talks to the backend.
async function request(path, options = {}) {
  const headers = { Authorization: "Bearer " + sessionStorage.getItem(CONFIG.TOKEN_KEY) };
  if (typeof options.body === "string") headers["Content-Type"] = "application/json";
  const response = await fetch(CONFIG.API_BASE_URL + path, { ...options, headers });
  if (!response.ok) throw new Error("Request failed: " + response.status);
  return response.status === 204 ? null : response.json();
}

const sampleMembers = [
  { id: "m1", name: "Asha Devi", age: 64, relation: "Mother", chats: [
    { id: "c1", date: "Today", title: "Knee stiffness", messages: [
      { sender: "user", text: "Her knee feels stiff in the morning." },
      { sender: "bot", text: "Sample reply. If there is swelling or pain, please see a doctor." }] }] },
  { id: "m2", name: "Anita Sharma", age: 39, relation: "Self", chats: [] }
];

const api = {
  // Expected from backend: { token }
  async login(email, password, isNewAccount) {
    if (!CONFIG.USE_BACKEND) return { token: "demo" };
    const path = isNewAccount ? CONFIG.ENDPOINTS.register : CONFIG.ENDPOINTS.login;
    return request(path, { method: "POST", body: JSON.stringify({ email, password }) });
  },
  // Expected: [{ id, name, age, relation, chats: [...] }]
  async getMembers() {
    return CONFIG.USE_BACKEND ? request(CONFIG.ENDPOINTS.members) : sampleMembers;
  },
  // Expected: the saved member
  async addMember(member) {
    if (!CONFIG.USE_BACKEND) return { ...member, id: "m" + Date.now(), chats: [] };
    return request(CONFIG.ENDPOINTS.members, { method: "POST", body: JSON.stringify(member) });
  },
  async deleteMember(memberId) {
    if (CONFIG.USE_BACKEND) await request(CONFIG.ENDPOINTS.members + "/" + memberId, { method: "DELETE" });
  },
  // Sends memberId, chatId, message, language, city and file. Expected: { reply, chatId }
  async sendMessage(data) {
    if (!CONFIG.USE_BACKEND) return { reply: "Demo reply. The real answer will come from the backend.", chatId: data.chatId };
    const form = new FormData();
    Object.entries(data).forEach(([key, value]) => value && form.append(key, value));
    return request(CONFIG.ENDPOINTS.chat, { method: "POST", body: form });
  }
};
