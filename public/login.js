const $ = (id) => document.getElementById(id);
let isNewAccount = false;

$("modeButton").onclick = () => {
  isNewAccount = !isNewAccount;
  $("loginButton").textContent = isNewAccount ? "Create account" : "Log in";
  $("modeButton").textContent = isNewAccount ? "Back to log in" : "Create account";
};

$("loginForm").onsubmit = async (event) => {
  event.preventDefault();
  try {
    const { token } = await api.login($("email").value, $("password").value, isNewAccount);
    sessionStorage.setItem(CONFIG.TOKEN_KEY, token);
    location.href = "index.html";
  } catch (error) {
    $("loginError").textContent = "Could not sign in. Check your details and try again.";
    $("loginError").hidden = false;
  }
};

$("loginError").textContent =
  error.message.includes("400") ? "This account may already exist. Use Back to log in." :
  error.message.includes("401") ? "Wrong email or password." :
  "Server problem: " + error.message;