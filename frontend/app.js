const passwordInput = document.querySelector("#password");
const showPasswordButton = document.querySelector(".show-password");
const loginForm = document.querySelector("#loginForm");
const loginMessage = document.querySelector("#loginMessage");
const loginButton = document.querySelector(".login-button");
const accountIdInput = document.querySelector("#accountId");

const API_URL = window.SEUNGJIN_CONFIG?.API_URL || "https://script.google.com/macros/s/AKfycbyPiTM2wEZ5d549g0R8pqLQB2FKE0Hz-7h_GYGfA_MVUq45-F3tTyITbT4A-yJ1ZldOCA/exec";

const loginU403 = window.SeungjinLoginU403?.enhance(
  loginForm?.closest(".u403") || loginForm,
  { busyText: "확인하는 중이에요", okText: "로그인했어요" }
);

if (!loginU403 && showPasswordButton && passwordInput) {
  showPasswordButton.addEventListener("click", () => {
    const shouldShow = passwordInput.type === "password";
    passwordInput.type = shouldShow ? "text" : "password";
    showPasswordButton.setAttribute("aria-pressed", String(shouldShow));
    showPasswordButton.setAttribute("aria-label", shouldShow ? "비밀번호 숨기기" : "비밀번호 보기");
  });
}

loginForm?.addEventListener("submit", (event) => {
  event.preventDefault();
  handleLogin();
});

async function handleLogin() {
  if (!loginButton || loginButton.disabled || loginButton.classList.contains("is-busy") || loginButton.classList.contains("is-ok")) {
    return;
  }
  const accountId = accountIdInput.value.trim();
  const password = passwordInput.value.trim();

  if (!accountId || !password) {
    const target = !accountId && !password ? "both" : !accountId ? "account" : "password";
    setMessage("계정 ID와 비밀번호를 확인해주세요.", "error", target);
    return;
  }

  if (!API_URL) {
    setMessage("로그인 API 주소가 아직 설정되지 않았습니다.", "error", "both");
    return;
  }

  setMessage("");
  if (loginU403) {
    loginU403.setBusy(true);
  } else {
    loginButton.disabled = true;
    loginButton.classList.add("is-busy");
  }

  let succeeded = false;
  try {
    let result;
    if (window.SeungjinDataGateway?.enabled) {
      result = await window.SeungjinDataGateway.login({ accountId, password });
    } else {
      result = await window.SeungjinHttp.request(API_URL, {
        method: "POST",
        timeoutMs: 65000,
        body: JSON.stringify({
          action: "login",
          payload: {
            accountId,
            password
          }
        })
      });
    }
    const loginResult = result.data || result;

    if (!result.ok || !loginResult.success) {
      const errorMessage = loginResult.message || result.message || "로그인에 실패했습니다.";
      const target = /아이디|계정/.test(errorMessage) && !/비밀번호/.test(errorMessage) ? "account" : "password";
      setMessage(errorMessage, "error", target);
      return;
    }

    succeeded = true;
    sessionStorage.setItem("seungjinAdminSession", JSON.stringify({
      ...loginResult.user,
      supabaseSessionToken: loginResult.supabaseSessionToken || "",
      supabaseSessionExpiresAt: loginResult.supabaseSessionExpiresAt || ""
    }));
    const successMessage = loginResult.message || "로그인되었습니다.";
    if (loginU403) {
      await loginU403.setSuccess(successMessage);
    } else {
      setMessage(successMessage, "success");
    }
    window.location.href = loginResult.user.role === "movement_plan_viewer" ? "./movement-plan-viewer.html" : "./admin.html";
  } catch (error) {
    setMessage(error.message || "로그인 서버에 연결할 수 없습니다. 잠시 후 다시 시도해주세요.", "error", "password");
  } finally {
    if (!succeeded) {
      if (loginU403) {
        loginU403.setBusy(false);
      } else {
        loginButton.disabled = false;
        loginButton.classList.remove("is-busy");
      }
    }
  }
}

function setMessage(message, type = "error", target = "auto") {
  if (loginU403) {
    if (!message) {
      loginU403.clearMessage();
    } else if (type === "success") {
      loginU403.setSuccess(message);
    } else {
      loginU403.setError(message, target);
    }
    return;
  }
  if (!loginMessage) return;
  loginMessage.textContent = message;
  loginMessage.classList.toggle("success", type === "success");
}
