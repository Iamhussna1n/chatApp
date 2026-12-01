import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import Dashboard from "../components/Dashboard";

type Endpoint = "auth" | "exists" | "list" | "send" | "email";
let handlers: Record<Endpoint, () => Promise<Response>>;
const fetchMock = jest.fn() as jest.MockedFunction<typeof fetch>;
const bob = "bob@example.test";
function reply(body: unknown = {}, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response;
}
function malformed(status = 500): Response {
  return {
    ...reply({}, status),
    json: async () => {
      throw new Error("not JSON");
    },
  } as Response;
}
function mount(authenticated = true, withEmail = true) {
  if (authenticated) localStorage.setItem("token", "test-session");
  if (withEmail) localStorage.setItem("userEmail", "alice@example.test");
  return render(
    <MemoryRouter initialEntries={["/dashboard"]}>
      <Routes>
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/login" element={<h1>Login page</h1>} />
      </Routes>
    </MemoryRouter>,
  );
}
async function openChat() {
  fireEvent.change(screen.getByLabelText("Recipient Email:"), {
    target: { value: "BOB@example.test" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Open Chat" }));
  await screen.findByText(`Chatting with ${bob}`);
  await act(async () => {});
}
function sendMessage(value = " hello ") {
  fireEvent.change(screen.getByPlaceholderText("Enter message..."), {
    target: { value },
  });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
}
beforeEach(() => {
  handlers = {
    auth: async () => reply(),
    exists: async () => reply({ exists: true }),
    list: async () => reply([]),
    send: async () => reply({ message: "sent" }, 201),
    email: async () => reply({ message: "email sent" }),
  };
  fetchMock.mockReset().mockImplementation(async (input) => {
    const url = String(input);
    if (url === "/api/auth/dashboard") return handlers.auth();
    if (url.startsWith("/api/auth/users/exists?")) return handlers.exists();
    if (url === "/api/messages/list") return handlers.list();
    if (url === "/api/messages/send") return handlers.send();
    if (url === "/api/messages/email") return handlers.email();
    throw new Error(`Unexpected URL: ${url}`);
  });
  globalThis.fetch = fetchMock;
});

test("redirects missing and invalid sessions to login", async () => {
  mount(false, false);
  await screen.findByRole("heading", { name: "Login page" });
  expect(fetchMock).not.toHaveBeenCalled();
});

test("a rejected session clears persisted identity", async () => {
  handlers.auth = async () => reply({}, 401);
  mount();
  await screen.findByRole("heading", { name: "Login page" });
  expect(localStorage.getItem("token")).toBeNull();
  expect(localStorage.getItem("userEmail")).toBeNull();
});

test("shows authentication connectivity failures", async () => {
  handlers.auth = async () => {
    throw new Error("offline");
  };
  mount();
  await screen.findByText("Unable to reach authentication service");
});

test("logout clears credentials and navigates to login", async () => {
  mount();
  fireEvent.click(screen.getByRole("button", { name: "Logout" }));
  await screen.findByRole("heading", { name: "Login page" });
  expect(localStorage.getItem("token")).toBeNull();
});

// Native type=email validation stops malformed addresses before submit, so
// this value passes it and reaches the shape check in the component.
test("rejects a recipient email without a dotted domain", async () => {
  mount();
  fireEvent.change(screen.getByLabelText("Recipient Email:"), {
    target: { value: "bob@localhost" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Open Chat" }));
  await screen.findByText("Enter a valid email address");
  expect(screen.queryByText(`Chatting with ${bob}`)).not.toBeInTheDocument();
});

test("validates recipient selection and handles a lost session", async () => {
  mount();
  fireEvent.click(screen.getByRole("button", { name: "Open Chat" }));
  await screen.findByText("Enter the recipient email");
  localStorage.removeItem("token");
  fireEvent.change(screen.getByLabelText("Recipient Email:"), {
    target: { value: bob },
  });
  fireEvent.click(screen.getByRole("button", { name: "Open Chat" }));
  await screen.findByRole("heading", { name: "Login page" });
});

test.each(["unknown", "unavailable", "invalid JSON"])(
  "rejects recipient lookup response %s",
  async (mode) => {
    handlers.exists = async () =>
      mode === "invalid JSON"
        ? malformed()
        : reply({ exists: false }, mode === "unavailable" ? 503 : 200);
    mount();
    fireEvent.change(screen.getByLabelText("Recipient Email:"), {
      target: { value: bob },
    });
    fireEvent.click(screen.getByRole("button", { name: "Open Chat" }));
    await screen.findByText(`User "${bob}" does not exist`);
    expect(screen.queryByText(`Chatting with ${bob}`)).not.toBeInTheDocument();
  },
);

test("handles expired recipient lookup authorization", async () => {
  handlers.exists = async () => reply({}, 401);
  mount();
  fireEvent.change(screen.getByLabelText("Recipient Email:"), {
    target: { value: bob },
  });
  fireEvent.click(screen.getByRole("button", { name: "Open Chat" }));
  await screen.findByRole("heading", { name: "Login page" });
});

test("handles an unreachable recipient service", async () => {
  handlers.exists = async () => {
    throw new Error("offline");
  };
  mount();
  fireEvent.change(screen.getByLabelText("Recipient Email:"), {
    target: { value: bob },
  });
  fireEvent.click(screen.getByRole("button", { name: "Open Chat" }));
  await screen.findByText("Unable to verify recipient");
});

test("renders conversation history and sends trimmed content to the selected user", async () => {
  let sent = false;
  handlers.list = async () =>
    reply(
      sent
        ? [
            {
              id: 1,
              userEmail: "alice@example.test",
              recipientEmail: bob,
              message: "hello",
              timeStamp: "2026-11-30T00:00:00Z",
            },
          ]
        : [],
    );
  handlers.send = async () => {
    sent = true;
    return reply({}, 201);
  };
  mount();
  await openChat();
  expect(screen.getByText("No messages yet.")).toBeInTheDocument();
  sendMessage();
  await screen.findByText(/: hello/);
  expect(fetchMock).toHaveBeenCalledWith(
    "/api/messages/send",
    expect.objectContaining({
      body: JSON.stringify({ recipientEmail: bob, message: "hello" }),
    }),
  );
  expect(screen.getByPlaceholderText("Enter message...")).toHaveValue("");
});

test("does not submit an empty message", async () => {
  mount();
  await openChat();
  sendMessage("   ");
  expect(
    fetchMock.mock.calls.some(([url]) => url === "/api/messages/send"),
  ).toBe(false);
});

test("polls every two seconds and clears the timer on unmount", async () => {
  jest.useFakeTimers();
  const intervalSpy = jest.spyOn(globalThis, "setInterval");
  const clearSpy = jest.spyOn(globalThis, "clearInterval");
  const { unmount } = mount();
  await openChat();
  const before = fetchMock.mock.calls.filter(
    ([url]) => url === "/api/messages/list",
  ).length;
  await act(async () => {
    jest.advanceTimersByTime(2000);
  });
  expect(
    fetchMock.mock.calls.filter(([url]) => url === "/api/messages/list"),
  ).toHaveLength(before + 1);
  // A token disappearing between polls must not send an anonymous history request.
  localStorage.removeItem("token");
  await act(async () => {
    jest.advanceTimersByTime(2000);
  });
  expect(
    fetchMock.mock.calls.filter(([url]) => url === "/api/messages/list"),
  ).toHaveLength(before + 1);
  const pollingIndex = intervalSpy.mock.calls.findIndex(
    ([, delay]) => delay === 2000,
  );
  const pollingTimer = intervalSpy.mock.results[pollingIndex].value;
  unmount();
  expect(clearSpy).toHaveBeenCalledWith(pollingTimer);
  localStorage.setItem("token", "test-session");
  await act(async () => {
    jest.advanceTimersByTime(2000);
  });
  expect(
    fetchMock.mock.calls.filter(([url]) => url === "/api/messages/list"),
  ).toHaveLength(before + 1);
});

test("history authorization failure ends the session", async () => {
  handlers.list = async () => reply({}, 401);
  mount();
  fireEvent.change(screen.getByLabelText("Recipient Email:"), {
    target: { value: bob },
  });
  fireEvent.click(screen.getByRole("button", { name: "Open Chat" }));
  await screen.findByRole("heading", { name: "Login page" });
});

test.each(["server", "fallback", "invalid JSON"])(
  "shows history loading errors %s",
  async (mode) => {
    handlers.list = async () =>
      mode === "invalid JSON"
        ? malformed()
        : reply(mode === "server" ? { message: "Database offline" } : {}, 500);
    mount();
    await openChat();
    await screen.findByText(
      mode === "server" ? "Database offline" : "Failed to load messages",
    );
  },
);

test("history network errors are caught without crashing the dashboard", async () => {
  handlers.list = async () => {
    throw new Error("offline");
  };
  mount();
  await openChat();
  expect(console.error).toHaveBeenCalled();
  expect(screen.getByRole("heading", { name: "ChatApp" })).toBeInTheDocument();
});

test.each(["server", "fallback", "invalid JSON", "network"])(
  "restores the send button after message failure %s",
  async (mode) => {
    handlers.send = async () => {
      if (mode === "network") throw new Error("offline");
      return mode === "invalid JSON"
        ? malformed()
        : reply(mode === "server" ? { message: "Storage failed" } : {}, 500);
    };
    mount();
    await openChat();
    sendMessage();
    await screen.findByText(
      mode === "server"
        ? "Storage failed"
        : mode === "network"
          ? "Network error while sending message"
          : "Failed to send message",
    );
    expect(screen.getByRole("button", { name: "Send" })).toBeEnabled();
  },
);

test.each(["send", "email"] as Endpoint[])(
  "clears credentials when %s rejects authorization",
  async (endpoint) => {
    handlers[endpoint] = async () => reply({}, 401);
    mount();
    await openChat();
    if (endpoint === "send") sendMessage();
    else fireEvent.click(screen.getByRole("button", { name: "Send Email" }));
    await screen.findByRole("heading", { name: "Login page" });
    expect(localStorage.getItem("token")).toBeNull();
  },
);

test.each(["send", "email"])(
  "does not request %s after the token disappears",
  async (endpoint) => {
    mount();
    await openChat();
    localStorage.removeItem("token");
    if (endpoint === "send") sendMessage();
    else fireEvent.click(screen.getByRole("button", { name: "Send Email" }));
    await screen.findByRole("heading", { name: "Login page" });
    expect(
      fetchMock.mock.calls.some(([url]) => url === `/api/messages/${endpoint}`),
    ).toBe(false);
  },
);

test("sends an email notification and shows its success status", async () => {
  mount(true, false);
  await openChat();
  fireEvent.click(screen.getByRole("button", { name: "Send Email" }));
  await screen.findByText(`Email sent successfully to ${bob}`);
  expect(fetchMock).toHaveBeenCalledWith(
    "/api/messages/email",
    expect.objectContaining({
      body: JSON.stringify({
        recipient: bob,
        context: "You have a notification from ",
      }),
    }),
  );
});

test.each(["server", "fallback", "invalid JSON", "network"])(
  "shows email failure %s and enables retry",
  async (mode) => {
    handlers.email = async () => {
      if (mode === "network") throw new Error("offline");
      return mode === "invalid JSON"
        ? malformed()
        : reply(mode === "server" ? { message: "Provider rejected" } : {}, 500);
    };
    mount();
    await openChat();
    fireEvent.click(screen.getByRole("button", { name: "Send Email" }));
    await screen.findByText(
      mode === "server"
        ? "Provider rejected"
        : mode === "network"
          ? "Network error while sending email"
          : "Failed to send email",
    );
    expect(screen.getByRole("button", { name: "Send Email" })).toBeEnabled();
  },
);

test.each(["send", "email"] as Endpoint[])(
  "disables the %s action while its request is pending",
  async (endpoint) => {
    let resolve!: (value: Response) => void;
    handlers[endpoint] = () =>
      new Promise((done) => {
        resolve = done;
      });
    mount();
    await openChat();
    if (endpoint === "send") sendMessage();
    else fireEvent.click(screen.getByRole("button", { name: "Send Email" }));
    expect(
      screen.getByRole("button", {
        name: endpoint === "send" ? "Sending..." : "Emailing...",
      }),
    ).toBeDisabled();
    await act(async () => {
      resolve(reply({}, 500));
    });
    await waitFor(() =>
      expect(
        screen.getByRole("button", {
          name: endpoint === "send" ? "Send" : "Send Email",
        }),
      ).toBeEnabled(),
    );
  },
);
