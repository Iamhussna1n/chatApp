import { createRoot } from "react-dom/client";
const mockRender = jest.fn();
jest.mock("react-dom/client", () => ({
  createRoot: jest.fn(() => ({ render: mockRender })),
}));
jest.mock("../App.tsx", () => ({ __esModule: true, default: () => null }));

test("mounts the application into the root element", async () => {
  document.body.innerHTML = '<div id="root"></div>';
  await import("../main");
  expect(createRoot).toHaveBeenCalledWith(document.getElementById("root"));
  expect(mockRender).toHaveBeenCalledTimes(1);
});
