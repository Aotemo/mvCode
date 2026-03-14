import { useState } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { AliveScope, KeepAlive } from 'react-activation';


// 导入页面
import OptimizerPage from "./pages/OptimizerPage";
import ManagerPage from "./pages/ManagerPage";
import AnalysisPage from "./pages/AnalysisPage";
import SettingsPage from './pages/SettingsPage'
import FilesPage from './pages/FilesPage';
import TestPage from "./pages/TestPage";
import TradeoffPage from "./pages/TradeoffPage";

// 导入组件
import {Sidebar} from './components/ui/Sidebar';

// 页面配置
const pages = [
  { path: "/", component: OptimizerPage, cacheKey: "OptimizerPage" },
  { path: "/manager", component: ManagerPage, cacheKey: "ManagerPage" },
  { path: "/analysis", component: AnalysisPage, cacheKey: "AnalysisPage" },
  { path: "/tradeoff", component: TradeoffPage, cacheKey: "TradeoffPage" },
  { path: "/settings", component: SettingsPage, cacheKey: "SettingsPage" },
  { path: "/files", component: FilesPage, cacheKey: "FilesPage" },
  { path: "/test", component: TestPage, cacheKey: "TestPage" },
];
export default function App() {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <BrowserRouter>
      {/* 主容器 */}
      <div className='min-h-screen bg-gradient-to-br from-gray-50 via-gray-100 to-slate-100
        dark:from-slate-900 dark:via-slate-900 dark:to-slate-800'>
        {/* 顶部导航栏 */}
        <Sidebar
          isOpen={sidebarOpen}
          onToggle={() => setSidebarOpen(prev => !prev)}
        />

        {/* 页面内容容器 */}
        <main className='pt-4 px-4 sm:px-6 pb-6
          scroll-smooth scrollbar-thin scrollbar-thumb-gray-300 dark:scrollbar-thumb-slate-600
          scrollbar-track-transparent'>
          <AliveScope>
            <Routes>
              {pages.map(({ path, component: PageComponent, cacheKey }) => (
                <Route
                  key={path}
                  path={path}
                  element={
                    <KeepAlive cacheKey={cacheKey}>
                      <PageComponent />
                    </KeepAlive>
                  }
                />
              ))}
            </Routes>
          </AliveScope>
        </main>
      </div>
    </BrowserRouter>
  );
}
