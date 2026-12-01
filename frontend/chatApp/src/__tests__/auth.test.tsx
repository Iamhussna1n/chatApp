import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import Login from "../components/Login";
import Signup from "../components/Signup";

const fetchMock = jest.fn() as jest.MockedFunction<typeof fetch>;
function response(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response;
}
function mount(kind: "login" | "signup") {
  render(
    <MemoryRouter initialEntries={[`/${kind}`]}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/signup" element={<Signup />} />
        <Route path="/dashboard" element={<h1>Authenticated dashboard</h1>} />
      </Routes>
    </MemoryRouter>,
  );
}
function submit(kind: "Login" | "Signup") {
  fireEvent.change(screen.getByLabelText("Email"), {
    target: { value: "Alice@example.test" },
  });
  fireEvent.change(screen.getByLabelText("Password"), {
    target: { value: "test-password" },
  });
  fireEvent.click(screen.getByRole("button", { name: kind }));
}
beforeEach(() => {
  globalThis.fetch = fetchMock;
  fetchMock.mockReset();
});

test("login stores the returned identity and navigates to the dashboard", async () => {
  fetchMock.mockResolvedValue(
    response({ token: "test-session", email: "alice@example.test" }),
  );
  mount("login");
  submit("Login");
  await screen.findByRole("heading", { name: "Authenticated dashboard" });
  expect(localStorage.getItem("token")).toBe("test-session");
  expect(localStorage.getItem("userEmail")).toBe("alice@example.test");
  expect(fetchMock).toHaveBeenCalledWith(
    "/api/auth/login",
    expect.objectContaining({
      method: "POST",
      body: JSON.stringify({
        email: "Alice@example.test",
        password: "test-password",
      }),
    }),
  );
});

test("login falls back to the normalized input email", async () => {
  fetchMock.mockResolvedValue(response({ token: "test-session" }));
  mount("login");
  submit("Login");
  await screen.findByRole("heading", { name: "Authenticated dashboard" });
  expect(localStorage.getItem("userEmail")).toBe("alice@example.test");
});

test.each(["Wrong credentials", undefined])(
  "login shows server or fallback errors %s",
  async (message) => {
    fetchMock.mockResolvedValue(response({ message }, 401));
    mount("login");
    submit("Login");
    await screen.findByText(
      message || "Wrong email or password, try logging in again",
    );
    expect(localStorage.getItem("token")).toBeNull();
    expect(screen.getByRole("button", { name: "Login" })).toBeEnabled();
  },
);

test("login recovers from invalid JSON and network failures", async () => {
  fetchMock.mockResolvedValueOnce({
    ...response({}, 500),
    json: async () => {
      throw new Error("not JSON");
    },
  } as Response);
  mount("login");
  submit("Login");
  await screen.findByText("Wrong email or password, try logging in again");
  fetchMock.mockRejectedValueOnce(new Error("offline"));
  submit("Login");
  await screen.findByText("Network error while logging in");
});

test("login disables duplicate submissions until the request completes", async () => {
  let resolve!: (result: Response) => void;
  fetchMock.mockReturnValue(
    new Promise<Response>((done) => {
      resolve = done;
    }),
  );
  mount("login");
  submit("Login");
  expect(screen.getByRole("button", { name: "Logging in..." })).toBeDisabled();
  resolve(response({}, 401));
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Login" })).toBeEnabled(),
  );
});

test("signup sends the credentials and returns to login", async () => {
  fetchMock.mockResolvedValue(response({ message: "Signup successful" }, 201));
  mount("signup");
  submit("Signup");
  await screen.findByRole("heading", { name: "Login" });
  expect(fetchMock).toHaveBeenCalledWith(
    "/api/auth/signup",
    expect.objectContaining({
      method: "POST",
      body: JSON.stringify({
        email: "Alice@example.test",
        password: "test-password",
      }),
    }),
  );
});

test.each(["Email already registered", undefined])(
  "signup shows server and fallback errors %s",
  async (message) => {
    fetchMock.mockResolvedValue(response({ message }, 409));
    mount("signup");
    submit("Signup");
    await screen.findByText(message || "Error while signing up");
    expect(screen.getByRole("button", { name: "Signup" })).toBeEnabled();
  },
);

test("signup handles non-JSON errors and an unreachable service", async () => {
  fetchMock.mockResolvedValueOnce({
    ...response({}, 500),
    json: async () => {
      throw new Error("not JSON");
    },
  } as Response);
  mount("signup");
  submit("Signup");
  await screen.findByText("Error while signing up");
  fetchMock.mockRejectedValueOnce(new Error("offline"));
  submit("Signup");
  await screen.findByText("Network error while signing up");
});

test("signup disables its submit button while saving", async () => {
  let resolve!: (result: Response) => void;
  fetchMock.mockReturnValue(
    new Promise<Response>((done) => {
      resolve = done;
    }),
  );
  mount("signup");
  submit("Signup");
  expect(screen.getByRole("button", { name: "Signing up..." })).toBeDisabled();
  resolve(response({}, 409));
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Signup" })).toBeEnabled(),
  );
});
