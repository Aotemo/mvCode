import { Menu, Bell, Search } from 'lucide-react';

interface HeaderProps {
  onMenuClick: () => void;
}

export const Header: React.FC<HeaderProps> = ({ onMenuClick }) => {
  return (
    <header className="h-16 flex items-center justify-between px-4 lg:px-6
      bg-white/80 backdrop-blur-md border-b border-gray-200/50 dark:bg-slate-900/80 dark:border-slate-700/50
      shadow-sm sticky top-0 z-20">
      {/* 左侧 - 汉堡菜单 + 标题 */}
      <div className="flex items-center gap-4">
        <button
          onClick={onMenuClick}
          className="lg:hidden p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-slate-800 text-gray-600 dark:text-slate-300 transition-colors"
        >
          <Menu size={22} />
        </button>
        <div className='hidden sm:flex items-center gap-2'>
          <span className="text-sm text-gray-500 dark:text-slate-400">数据库优化平台</span>
        </div>
      </div>

      {/* 右侧 - 搜索和通知 */}
      <div className="flex items-center gap-2">
        {/* 搜索框 */}
        <div className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-lg bg-gray-100 dark:bg-slate-800 border border-transparent focus-within:border-blue-500 focus-within:bg-white dark:focus-within:bg-slate-700 transition-all">
          <Search size={16} className="text-gray-400" />
          <input
            type="text"
            placeholder="搜索..."
            className="bg-transparent border-none outline-none text-sm w-32 text-gray-700 dark:text-slate-200 placeholder-gray-400"
          />
        </div>

        {/* 通知按钮 */}
        <button className="p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-slate-800 text-gray-600 dark:text-slate-300 transition-colors relative">
          <Bell size={20} />
          <span className="absolute top-1 right-1 w-2 h-2 bg-red-500 rounded-full"></span>
        </button>
      </div>
    </header>
  );
};
