import { Route, Routes } from "react-router";
import Viewer from "./pages/view";
import Editor from "./pages/edit";

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Viewer />} />
      <Route path="/edit" element={<Editor />} />
    </Routes>
  );
}
