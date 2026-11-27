document.addEventListener("DOMContentLoaded", async () => {
  const sb = initSupabase();
  if (!sb) {
    console.error("Supabase не инициализирован");
    return;
  }

  // ==== Route guard ====
  const { data: { session } } = await sb.auth.getSession();
  if (!session) {
    window.location.href = "login.html";
    return;
  }

  // ==== Текущий активный чат ====
  let activeChatId = null;

  // ==== Скачивание диалога ====
  const btnExport = document.getElementById("btn-export");
  if (btnExport) {
    btnExport.addEventListener("click", async () => {
      if (!activeChatId || !session || !session.user) return;

      try {
      // Меняем иконку на "загрузка" (опционально, можно просто текст)
        btnExport.style.opacity = "0.5";
        btnExport.style.pointerEvents = "none";

              const lang = localStorage.getItem("clomilu-language") || "fr";
      const url = `https://elenazernova-jaunty-lake-8315.fly.dev/api/chat/${activeChatId}/export?user_id=${session.user.id}&lang=${lang}`;
        const response = await fetch(url);

        if (!response.ok) throw new Error("Ошибка сервера");

        const htmlText = await response.text();

      // Создаём файл
        const blob = new Blob([htmlText], { type: "text/html;charset=utf-8" });
        const downloadUrl = URL.createObjectURL(blob);
      
      // Формируем имя файла: дата + ID чата (чтобы не было дублей)
        const date = new Date().toISOString().slice(0, 10);
        const filename = `clomilu-dialog-${date}-${activeChatId.slice(0, 4)}.html`;

      // Инициируем скачивание
        const a = document.createElement("a");
        a.href = downloadUrl;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(downloadUrl);

      } catch (error) {
        console.error("Ошибка скачивания:", error);
        alert("Не удалось скачать диалог. Попробуйте ещё раз.");
      } finally {
      // Возвращаем иконку
        btnExport.style.opacity = "1";
        btnExport.style.pointerEvents = "auto";
      }
    });
  }

  // ==== Скрытие диалога из истории ====
const btnHide = document.getElementById("btn-hide");
if (btnHide) {
  btnHide.addEventListener("click", async () => {
    if (!activeChatId || !session || !session.user) return;

    // Простое подтверждение (без нагнетания, как договаривались)
    const lang = localStorage.getItem("clomilu-language") || "fr";
    const confirmMsg = (typeof translations !== "undefined" && translations[lang] && translations[lang].app && translations[lang].app.hideConfirm)
    || "Скрыть этот диалог из истории? Он больше не будет отображаться...";
    if (!confirm(confirmMsg)) return;

    try {
      // Блокируем кнопку на время запроса
      btnHide.style.opacity = "0.5";
      btnHide.style.pointerEvents = "none";

      const url = `https://elenazernova-jaunty-lake-8315.fly.dev/api/chat/${activeChatId}/hide?user_id=${session.user.id}`;
      const response = await fetch(url, { method: "POST" });
      
      if (!response.ok) throw new Error("Ошибка сервера");
      const data = await response.json();
      
      if (data.status === "ok") {
        // Убираем чат из сайдбара без перезагрузки страницы
        const chatItem = document.querySelector(`.sidebar-chat-item[data-chat-id="${activeChatId}"]`);
        if (chatItem) chatItem.remove();

        // Сбрасываем состояние на "новый чат"
        startNewChat(); 
        
        // Перезагружаем историю, чтобы обновить группы (если группа стала пустой — она исчезнет)
        await reloadChats();
      } else {
        alert("Не удалось скрыть диалог.");
      }
    } catch (error) {
      console.error("Ошибка скрытия:", error);
      alert("Не удалось скрыть диалог. Попробуйте ещё раз.");
    } finally {
      // Возвращаем кнопку в строй
      btnHide.style.opacity = "1";
      btnHide.style.pointerEvents = "auto";
    }
  });
}

  // ==== Показ email на /settings ====
  const emailEl = document.getElementById("settings-email");
  if (emailEl && session.user && session.user.email) {
    emailEl.textContent = session.user.email;
  } else if (emailEl) {
    emailEl.textContent = "—";
  }

  // ==== Подсветка активного языка (только визуал) ====
  const settingsLangButtons = document.querySelectorAll(".settings-lang");

  function updateActiveLanguage(lang) {
    settingsLangButtons.forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.lang === lang);
    });
  }

  // Начальная подсветка
  const currentLang = localStorage.getItem("clomilu-language") || document.documentElement.lang || "fr";
  updateActiveLanguage(currentLang);

  // Обновление подсветки при переключении языка
  document.addEventListener("clomilu-language-changed", (event) => {
    updateActiveLanguage(event.detail.lang);
  });

  // Перерисовываем историю при смене языка (заголовки групп и названия месяцев)
  document.addEventListener("clomilu-language-changed", () => {
  reloadChats();
  });

  // ==== SignOut ====
  const signoutBtn =
    document.getElementById("app-signout") ||
    document.getElementById("settings-signout");
  if (signoutBtn) {
    signoutBtn.addEventListener("click", async () => {
      await sb.auth.signOut();
      window.location.href = "index.html";
    });
  }

  // ==== Загрузка списка чатов ====
  const chatsContainer = document.querySelector(".sidebar-chats");
  if (chatsContainer) {
    await reloadChats();
  }

  async function reloadChats() {
    if (!chatsContainer) return;

    chatsContainer
      .querySelectorAll(".sidebar-chat-list, .sidebar-empty, .sidebar-section-title:not(#sidebar-main-title)")
      .forEach((el) => el.remove());

    const { data: chats, error } = await sb
      .from("chats")
      .select("id, title, status, created_at, updated_at, completed_at, hidden_at")
      .is("hidden_at", null)
      .order("updated_at", { ascending: false });

    if (error) {
      console.error("Ошибка загрузки чатов:", error);
      return;
    }

    if (!chats || chats.length === 0) {
      const empty = document.createElement("p");
      empty.className = "sidebar-empty";
      empty.setAttribute("data-i18n", "app.noChats");
      empty.textContent = "Aucune conversation pour l'instant.";
      chatsContainer.appendChild(empty);
      return;
    }

        // --- НАЧАЛО ГРУППИРОВКИ ---
    const now = new Date();
    const startOfWeek = new Date(now);
    // Отнимаем дни, чтобы дойти до понедельника. getDay() возвращает 0 для воскресенья.
    const dayOfWeek = now.getDay() === 0 ? 7 : now.getDay();
    startOfWeek.setDate(now.getDate() - dayOfWeek + 1);
    startOfWeek.setHours(0, 0, 0, 0);

    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    const groups = [];
    const groupMap = {};

    chats.forEach(chat => {
      const d = new Date(chat.updated_at || chat.created_at);
      let groupKey, groupLabel;

      const lang = localStorage.getItem("clomilu-language") || "fr";
      const t = (key) => (translations[lang] && translations[lang].app && translations[lang].app[key]) || key;

      if (d >= startOfWeek) {
        groupKey = "week";
        groupLabel = t("historyThisWeek");
      } else if (d >= startOfMonth) {
        groupKey = "month";
        groupLabel = t("historyThisMonth");
      } else {
        const year = d.getFullYear();
        const month = d.getMonth();
        groupKey = `${year}-${month}`;
        
        // Название месяца через Intl (работает для всех языков)
        const monthName = new Intl.DateTimeFormat(lang, { month: 'long' }).format(d);
        // Делаем первую букву заглавной (в некоторых языках Intl возвращает строчными)
        const capitalizedMonth = monthName.charAt(0).toUpperCase() + monthName.slice(1);
        
        groupLabel = `${capitalizedMonth} ${year !== now.getFullYear() ? year : ''}`.trim();
      }

      if (!groupMap[groupKey]) {
        groupMap[groupKey] = { label: groupLabel, chats: [] };
        groups.push(groupMap[groupKey]);
      }
      groupMap[groupKey].chats.push(chat);
    });

    // Рисуем только если групп больше 1, либо если группа одна, но в ней > 1 чата
    const shouldShowLabels = groups.length > 1 || (groups.length === 1 && groups[0].chats.length > 1);

    groups.forEach(group => {
      if (shouldShowLabels) {
        const groupTitle = document.createElement("p");
        groupTitle.className = "sidebar-section-title";
        groupTitle.style.marginTop = "16px"; // Чуть отступаем от предыдущей группы
        groupTitle.textContent = group.label;
        chatsContainer.appendChild(groupTitle);
      }

      const list = document.createElement("div");
      list.className = "sidebar-chat-list";

      group.chats.forEach((chat) => {
        const item = document.createElement("a");
        item.href = "app.html?chat=" + chat.id;
        item.className = "sidebar-chat-item";
        item.dataset.chatId = chat.id;
        if (chat.status === "completed") item.classList.add("is-completed");
        if (chat.id === activeChatId) item.classList.add("is-active");
        item.textContent = chat.title || "Sans titre";

        item.addEventListener("click", (e) => {
          const conversationEl = document.getElementById("app-conversation");
          if (conversationEl) {
            e.preventDefault();
            openChat(chat.id);
          }
        });
        
        list.appendChild(item);
      });

      chatsContainer.appendChild(list);
    });
    // --- КОНЕЦ ГРУППИРОВКИ ---
  }

    function updateChatActionsVisibility(hasMessages) {
    const actions = document.getElementById("chat-actions");
    if (!actions) return;

    if (activeChatId && hasMessages) {
      actions.removeAttribute("hidden");
    } else {
      actions.setAttribute("hidden", "true");
    }
  }

  // ==== Рендер одного сообщения ====
  function renderMessage(role, content) {
    const article = document.createElement("article");
    article.className = role === "user" ? "msg msg-user" : "msg msg-clomilu";

    const body = document.createElement("div");
    body.className = "msg-body";

    let html = content
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/\n\n/g, "</p><p>")
      .replace(/\n/g, "<br>");

    body.innerHTML = "<p>" + html + "</p>";
    article.appendChild(body);
    setTimeout(() => {
      const conversation = document.getElementById("app-conversation");
      if (conversation) conversation.scrollTop = conversation.scrollHeight;
    }, 50);
    return article;
  }

  // ==== Индикатор ожидания ответа ====
  function showTypingIndicator(container) {
    const el = document.createElement("div");
    el.className = "typing-indicator";
    el.innerHTML = `
      <span class="typing-dots">
        <span></span><span></span><span></span>
      </span>
    `;
    container.appendChild(el);
    container.scrollTop = container.scrollHeight;
    return el;
  }

  // ==== Открыть чат ====
  async function openChat(chatId) {
    const conversation = document.getElementById("app-conversation");
    if (!conversation) return;

    activeChatId = chatId;

    // Проверяем статус чата
    const { data: chatData } = await sb.from("chats").select("status").eq("id", chatId).single();
    const isCompleted = chatData?.status === "completed";

    // Блокируем или разблокируем поле ввода
    const inputForm = document.getElementById("app-input");
    const textarea = inputForm.querySelector("textarea");
    if (isCompleted) {
      textarea.disabled = true;
      const lang = localStorage.getItem("clomilu-language") || "fr";
      textarea.placeholder = (typeof translations !== "undefined" && translations[lang] && translations[lang].app && translations[lang].app.chatcompletedplaceholder)
        || "Dialogue terminé. Commencez-en un nouveau.";
      inputForm.querySelector(".app-send").disabled = true;

    } else {
      textarea.disabled = false;
      textarea.placeholder = "Décrivez votre situation…";
      inputForm.querySelector(".app-send").disabled = textarea.value.trim().length === 0;
    }

    const { data: messages, error } = await sb
      .from("messages")
      .select("role, content, created_at")
      .eq("chat_id", chatId)
      .order("created_at", { ascending: true });

    if (error) {
      console.error("Ошибка загрузки сообщений:", error);
      return;
    }

    // Очищаем все, КРОМЕ статического уведомления
    conversation.querySelectorAll(".msg:not(.msg-notice)").forEach(el => {
      el.remove();
    });

    // Сообщения из БД
    (messages || []).forEach((msg) => {
      conversation.appendChild(renderMessage(msg.role, msg.content));
    });

        // Показываем кнопки, если в чате есть сообщения
    updateChatActionsVisibility((messages || []).length > 0);
    
    setTimeout(() => {
      conversation.scrollTop = conversation.scrollHeight;
    }, 100);

    // Обновить активный класс в sidebar
    if (chatsContainer) {
      chatsContainer.querySelectorAll(".sidebar-chat-item").forEach((el) => {
        el.classList.toggle("is-active", el.dataset.chatId === chatId);
      });
    }
  }

  // ==== Новый чат — просто сброс состояния ====
  function startNewChat() {
    activeChatId = null;

    const conversation = document.getElementById("app-conversation");
    if (conversation) {
      // Очищаем все, КРОМЕ статического уведомления
      conversation.querySelectorAll(".msg:not(.msg-notice)").forEach(el => {
        el.remove();
      });
    }
        // При создании нового чата кнопки скрыты
    updateChatActionsVisibility(false);

    if (chatsContainer) {
      chatsContainer.querySelectorAll(".sidebar-chat-item").forEach((el) => {
        el.classList.remove("is-active");
      });
    }

    const textarea = document.querySelector("#app-input textarea");
    if (textarea) textarea.focus();
  }

  const newChatBtns = document.querySelectorAll(".sidebar-new, .app-new-btn");
  newChatBtns.forEach((btn) => {
    btn.addEventListener("click", startNewChat);
  });

  // ==== Создание чата с первым сообщением ====
  async function createChatWithMessage(text) {
    const { data: newChat, error } = await sb
      .from("chats")
      .insert({
        user_id: session.user.id,
        title: null,
        status: "active"
      })
      .select()
      .single();

    if (error) {
      console.error("Ошибка создания чата:", error);
      return null;
    }

    const { error: msgError } = await sb
      .from("messages")
      .insert({
        chat_id: newChat.id,
        role: "user",
        content: text
      });

    if (msgError) {
      console.error("Ошибка записи сообщения:", msgError);
      return null;
    }

        // Фолбэк: 30 символов, обрезаем по последнему пробелу
    let title = text.slice(0, 30);
    if (text.length > 30) {
      const lastSpace = title.lastIndexOf(" ");
      if (lastSpace > 15) title = title.slice(0, lastSpace);
      title += "…";
    }

        await sb
      .from("chats")
      .update({ title })
      .eq("id", newChat.id);

    // 3. Обновляем сайдбар, чтобы чат появился с фолбэк-названием
    if (typeof reloadChats === "function") await reloadChats();

    // 4. Генерируем финальное название (только при создании чата)
    const lang = localStorage.getItem("clomilu-language") || "fr";
    try {
      const res = await fetch(`https://elenazernova-jaunty-lake-8315.fly.dev/api/chat/${newChat.id}/generate-title?user_id=${session.user.id}&lang=${lang}`, { method: "POST" });
      const data = await res.json();
      if (data.status === "ok" && data.title) {
        await reloadChats(); // Обновляем сайдбар с красивым названием
      }
    } catch (err) {
      console.error("Ошибка генерации названия:", err);
    }

    activeChatId = newChat.id;
    return newChat.id;
  }

  // ==== Отправка сообщения ====
  async function sendMessage(text) {
    const conversation = document.getElementById("app-conversation");
    if (conversation) {
      conversation.appendChild(renderMessage("user", text));
      conversation.scrollTop = conversation.scrollHeight;
    }

    if (activeChatId === null) {
      const newId = await createChatWithMessage(text);
      if (!newId) return false;
    } else {
      const { error } = await sb
        .from("messages")
        .insert({ chat_id: activeChatId, role: "user", content: text });
        // Сразу обновляем историю, чтобы новый чат появился в сайдбаре
    if (typeof reloadChats === "function") {
      await reloadChats();
    }

      if (error) {
        console.error("Ошибка записи сообщения:", error);
        return false;
      }
    }

    // 1. Показать индикатор ДО запроса
  const typingEl = showTypingIndicator(conversation);

  try {
  const response = await fetch("https://elenazernova-jaunty-lake-8315.fly.dev/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: activeChatId,
      user_message: text,
      user_id: session.user.id
    })
  });

    if (!response.ok) {
      console.error("Ошибка сервера:", await response.text());
  }

    // 2. После ответа сервера читаем последнее сообщение из базы
    const { data: newMessages, error: fetchErr } = await sb
      .from("messages")
      .select("role, content")
      .eq("chat_id", activeChatId)
      .order("created_at", { ascending: false })
      .limit(1);

    // 3. Убираем индикатор ПЕРЕД отрисовкой — иначе он останется под сообщением
    typingEl.remove();

    if (!fetchErr && newMessages && newMessages.length > 0) {
      const lastMsg = newMessages[0];
      if (lastMsg.role === "assistant") {
        conversation.appendChild(renderMessage("assistant", lastMsg.content));
        conversation.scrollTop = conversation.scrollHeight;
      }
    }
  } catch (error) {
    typingEl.remove();
    console.error("Не удалось связаться с сервером:", error);
  }

  return true;
  }

  // ==== Поле ввода ====
  const inputForm = document.getElementById("app-input");
  if (inputForm) {
    const textarea = inputForm.querySelector("textarea");
    const sendBtn = inputForm.querySelector(".app-send");

    function autoResize() {
      textarea.style.height = "auto";
      textarea.style.height = Math.min(textarea.scrollHeight, 200) + "px";
      sendBtn.disabled = textarea.value.trim().length === 0;

      const conversation = document.getElementById("app-conversation");
      if (conversation) {
        conversation.scrollTop = conversation.scrollHeight;
      }
    }

    textarea.addEventListener("input", autoResize);
    
    textarea.addEventListener("input", () => {
      localStorage.setItem("clomilu-draft", textarea.value);
    });
    
    const savedDraft = localStorage.getItem("clomilu-draft");
    if (savedDraft) {
      textarea.value = savedDraft;
    }
    
    autoResize();

    textarea.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        inputForm.dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
      }
    });

    inputForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const text = textarea.value.trim();
      if (!text) return;

      textarea.value = "";
      localStorage.removeItem("clomilu-draft");
      autoResize();

      await sendMessage(text);
    });
  }

  // ==== Мобильный sidebar ====
  const menuBtn = document.querySelector(".app-menu-btn");
  const sidebar = document.getElementById("app-sidebar");
  const overlay = document.getElementById("app-overlay");

  function openSidebar() {
    sidebar.classList.add("is-open");
    overlay.hidden = false;
  }
  function closeSidebar() {
    sidebar.classList.remove("is-open");
    overlay.hidden = true;
  }

  if (menuBtn && sidebar && overlay) {
    menuBtn.addEventListener("click", openSidebar);
    overlay.addEventListener("click", closeSidebar);
  }
  if (sidebar) {
    sidebar.querySelectorAll("a").forEach((link) => {
      link.addEventListener("click", closeSidebar);
    });
  }

  // ==== Инициализация ====
  startNewChat();

  // ==== Удаление аккаунта ====
  const deleteAccountBtn = document.getElementById("delete-account-btn");
  if (deleteAccountBtn) {
    deleteAccountBtn.addEventListener("click", async () => {
      const lang = localStorage.getItem("clomilu-language") || "fr";
      const dict = translations[lang]?.settings || translations["fr"].settings;

      const isConfirmed = confirm(dict.dangerConfirm);
      if (!isConfirmed) return;

      deleteAccountBtn.disabled = true;
      const originalText = deleteAccountBtn.innerHTML;
      deleteAccountBtn.innerHTML = `<span>${dict.dangerDeleting}</span>`;

      try {
        const response = await fetch("https://elenazernova-jaunty-lake-8315.fly.dev/api/delete-account", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ user_id: session.user.id })
        });

        if (response.ok) {
          await sb.auth.signOut();
          window.location.href = "index.html";
        } else {
          alert(dict.dangerError);
          deleteAccountBtn.disabled = false;
          deleteAccountBtn.innerHTML = originalText;
        }
      } catch (err) {
        console.error(err);
        alert(dict.dangerNetworkError);
        deleteAccountBtn.disabled = false;
        deleteAccountBtn.innerHTML = originalText;
      }
    });
  }

  // ==== Обновление пароля (на странице update-password.html) ====
  const updatePasswordForm = document.getElementById("update-password-form");
  if (updatePasswordForm) {
    updatePasswordForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      
      const newPassword = document.getElementById("new-password").value;
      const confirmPassword = document.getElementById("confirm-password").value;
      
      const lang = localStorage.getItem("clomilu-language") || "fr";
      const dict = translations[lang]?.updatePassword || translations["fr"].updatePassword;

      if (newPassword !== confirmPassword) {
        alert(dict.passwordMismatch || "Пароли не совпадают");
        return;
      }

      const { error } = await sb.auth.updateUser({ password: newPassword });

      if (error) {
        alert(dict.error || error.message);
      } else {
        alert(dict.success);
        window.location.href = "settings.html";
      }
    });
  } 
});
