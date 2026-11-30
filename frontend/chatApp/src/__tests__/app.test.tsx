import { render, screen } from "@testing-library/react";
import App from "../App";

beforeEach(() => {
  globalThis.fetch = jest
    .fn()
    .mockResolvedValue({ ok: true, json: async () => ({}) });
});
test.each([
  ["/", "Login"],
  ["/login", "Login"],
  ["/signup", "Sign Up"],
  ["/dashboard", "ChatApp"],
])("routes %s to %s", (url, heading) => {
  window.history.replaceState({}, "", url);
  if (url === "/dashboard") localStorage.setItem("token", "test-session");
  render(<App />);
  expect(screen.getByRole("heading", { name: heading })).toBeInTheDocument();
});
