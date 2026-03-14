// src/pages/OptimizerPage.tsx (示例)
import { InfoCard } from '../components/InfoCard';

const items = [
  {
    imageUrl: 'https://images.unsplash.com/photo-1517694712202-14dd9538aa97',
    title: '构建现代 Web 应用',
    description: '探索使用 React、Vite 和 Tailwind CSS 构建高性能应用的最新技术。',
    tags: ['React', 'Web Dev']
  },
  {
    imageUrl: 'https://images.unsplash.com/photo-1550745165-9bc0b252726a',
    title: '响应式设计精髓',
    description: '学习如何利用 Tailwind CSS 的移动端优先方法论创建在任何设备上都表现出色的界面。',
    tags: ['Tailwind', 'Responsive']
  }
];

export default function OptimizerPage() {
  return (
    <div className="p-4">
      <h1 className="text-2xl font-bold mb-4">组件库</h1>
      {/* 
        使用 Grid 布局来容纳卡片
        - 默认单列 (grid-cols-1)
        - lg 及以上屏幕变为两列 (lg:grid-cols-2)
      */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {items.map(item => (
          <InfoCard 
            key={item.title}
            imageUrl={item.imageUrl}
            title={item.title}
            description={item.description}
            tags={item.tags}
          />
        ))}
      </div>
    </div>
  );
}