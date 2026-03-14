import React, { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { Spin, Alert } from 'antd';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorker;

interface PdfViewerProps {
  url: string;
}

const PdfViewer: React.FC<PdfViewerProps> = ({ url }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // 移除未使用的状态，避免类型检查报错

  useEffect(() => {
    const renderPdf = async () => {
      if (!containerRef.current) return;
      
      setLoading(true);
      setError(null);
      containerRef.current.innerHTML = ''; // 清理旧页面

      try {
        const loadingTask = pdfjsLib.getDocument(url);
        const pdf = await loadingTask.promise;

        // 逐页渲染
        for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
          const page = await pdf.getPage(pageNum);
          const viewport = page.getViewport({ scale: 1.5 });

          const canvas = document.createElement('canvas');
          const context = canvas.getContext('2d');
          canvas.height = viewport.height;
          canvas.width = viewport.width;
          canvas.style.marginBottom = '1rem';
          canvas.style.boxShadow = '0 2px 8px rgba(0,0,0,0.1)';
          
          containerRef.current?.appendChild(canvas);

          if (context) {
            // @ts-expect-error pdfjs render typing mismatch
            await page.render({ canvasContext: context, viewport }).promise;
          }
        }
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : String(e);
        setError(`加载 PDF 失败: ${msg}`);
      } finally {
        setLoading(false);
      }
    };

    if (url) {
      renderPdf();
    }
  }, [url]);

  return (
    <div className="w-full h-full overflow-y-auto bg-gray-100 p-4 text-center">
      {loading && (
        <div className="pt-20">
          <Spin size="large" tip="正在加载 PDF 文档..." />
        </div>
      )}
      {error && <Alert message="错误" description={error} type="error" showIcon />}
      <div ref={containerRef} className="flex flex-col items-center" />
    </div>
  );
};

export default PdfViewer;
