// src/components/InfoCard.tsx

import React from 'react';

interface InfoCardProps {
  imageUrl: string;
  title: string;
  description: string;
  tags?: string[];
}

export const InfoCard: React.FC<InfoCardProps> = ({ imageUrl, title, description, tags }) => {
  return (
    // 1. 外部容器：圆角、阴影、背景色，并设置 overflow-hidden 以便内部图片圆角生效
    <div className="bg-white dark:bg-zinc-800 rounded-xl shadow-md overflow-hidden m-4">
      {/* 2. 布局容器：默认垂直排列 (flex-col)，在中等屏幕(md)及以上变为水平排列 (md:flex-row) */}
      <div className="md:flex">
        {/* 3. 图片部分 */}
        <div className="md:flex-shrink-0">
          <img 
            // 默认高度48，宽度撑满。中等屏幕及以上，高度撑满容器，宽度固定为48
            className="h-48 w-full object-cover md:h-full md:w-48" 
            src={imageUrl} 
            alt={title} 
          />
        </div>
        {/* 4. 内容部分 */}
        <div className="p-8">
          <div className="uppercase tracking-wide text-sm text-indigo-500 font-semibold">
            {tags && tags.join(', ')}
          </div>
          <a href="#" className="block mt-1 text-lg leading-tight font-medium text-black dark:text-white hover:underline">
            {title}
          </a>
          <p className="mt-2 text-slate-500 dark:text-slate-400">
            {description}
          </p>
        </div>
      </div>
    </div>
  );
};