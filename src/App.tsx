import { BrowserRouter, Routes, Route } from 'react-router-dom'
import Home from './webpages/Home'
import Writing from './webpages/Writing'
import Poem from './webpages/Poem'
import Photography from './webpages/Photography'
import Projects from './webpages/Projects'
import ProjectDetail from './webpages/ProjectDetail'
import Navbar from './components/Navbar'
import Footer from './components/Footer'
import ScrollToTop from './components/ScrollToTop'

export default function App() {
  return (
      <BrowserRouter>
        <ScrollToTop />
        <Navbar />
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/writing" element={<Writing />} />
          <Route path="/poem" element={<Poem />} />
          <Route path="/photography" element={<Photography />} />
          <Route path="/projects" element={<Projects />} />
          <Route path="/projects/:slug" element={<ProjectDetail />} />
        </Routes>
        <Footer />
      </BrowserRouter>
  )
}