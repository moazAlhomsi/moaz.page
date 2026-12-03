import { Route, Routes } from "react-router-dom";
import Shell from "./components/Shell";
import Home from "./pages/Home";
import Projects from "./pages/Projects";
import ProjectDetail from "./pages/ProjectDetail";
import Analysis from "./pages/Analysis";
import NotFound from "./pages/NotFound";

export default function App() {
  return (
    <Shell>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/projects" element={<Projects />} />
        <Route path="/projects/:slug" element={<ProjectDetail />} />
        <Route path="/analysis" element={<Analysis />} />
        <Route path="/analysis/:tab" element={<Analysis />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Shell>
  );
}
