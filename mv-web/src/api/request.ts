import axios from 'axios';

// 创建 axios 实例
const client = axios.create({
  baseURL: '/api', // 配合 vite proxy，请求会自动转发到 localhost:8000/api
  timeout: 300000,  // LLM 和压测可能耗时较长，设置 60s 超时
});

// 响应拦截器（可选：处理全局错误）
client.interceptors.response.use(
  (response) => response,
  (error) => {
    console.error('API Error:', error);
    return Promise.reject(error);
  }
);

export default client;

// === 接口定义 ===

// 优化器接口
export const optimizerApi = {
    // 分析接口
    analyze: (sql: string) => 
        client.post('/optimizer/analyze', { sql }),
    analyzeDual: (sql: string) =>
        client.post('/optimizer/analyze-dual', { sql }),

    // 部署视图
    deploy: (viewSql: string, viewName: string, opts?: { on_exists?: 'skip' | 'overwrite' | 'rename'; recommended_index?: string }) => 
        client.post('/optimizer/deploy', { view_sql: viewSql, view_name: viewName, on_exists: opts?.on_exists, recommended_index: opts?.recommended_index }),

    // 保存方案
    save: (data: { 
        original_sql: string, 
        view_sql: string, 
        explanation: string, 
        recommended_index?: string,
        view_name?: string,
        optimized_sql?: string | null,
        write_sql?: string | null,
        view_type?: 'full' | 'partial',
        partial_predicate?: string | null,
        hardware_aware_explanation?: string | null,
        hardware_agnostic_explanation?: string | null,
        refresh_command?: string | null,
        refresh_mode?: string | null
    }) => client.post('/optimizer/save', data),

    getHistory: () => client.get('/optimizer/history'),
    getTradeoff: () => client.get('/optimizer/tradeoff')

};

// 仪表盘/压测接口
export const dashboardApi = {
  // 设置 CPU 负载
  setLoad: (cores: number) => 
    client.post('/dashboard/set-load', { cores }),
  
  // 运行基准测试对比
  runTest: (originalSql: string, viewName: string, runs: number = 5) => 
    client.post('/dashboard/run-test', { 
        original_sql: originalSql, 
        view_name: viewName,
        runs: runs 
    })
};

export const managerApi = {
  // 获取列表
  getList: () => client.get('/manager/list'),
  
  // 刷新视图
  refresh: (name: string, concurrently?: boolean, recommended_index?: string) => 
    client.post('/manager/refresh', { name, concurrently: !!concurrently, recommended_index }),
  
  // 删除视图
  delete: (name: string) => client.post('/manager/delete', { name })
};

export const systemApi = {
  // 获取状态
  getStatus: () => client.get('/system/status'),

  // 切换环境
  switchEnv: (configName: 'server210' | 'server58') => client.post('/system/switch-env', { config_name: configName }),

  getDatabases: () => client.get('/system/databases'),

  switchDb: (dbname: string) => client.post('/system/switch-db', { dbname }),

  // 获取当前数据库的表结构
  getTables: () => client.get<{
    tables: Array<{
      name: string;
      columns: Array<{ name: string; type: string; nullable: boolean }>;
    }>;
  }>('/system/tables'),

  // 验证 SQL 语法和表/字段存在性
  validateSql: (sql: string) => client.post<{
    valid: boolean;
    errors: Array<{
      line: number;
      column: number;
      message: string;
      severity: 'error' | 'warning';
    }>;
  }>('/system/validate-sql', { sql })
};


export const filesApi = {
  list: () => client.get('/files/list'),
  checkChunks: (fileId: string) => client.get('/files/upload/check', { params: { file_id: fileId } }),
  uploadChunk: (formData: FormData) => client.post('/files/upload/chunk', formData),
  mergeChunks: (data: { file_id: string; filename: string; subdir: string; total_chunks: number }) => client.post('/files/upload/merge', data),

  content: (path: string) => client.get('/files/content', { params: { path } }),
  rawUrl: (path: string) => `/api/files/raw?path=${encodeURIComponent(path)}`,
  contentBlob: (path: string) => client.get('/files/content', { 
  params: { path }, 
  responseType: 'blob'
  }),
  save: (path: string, content: string) => client.post('/files/save', { path, content }),
  remove: (path: string) => client.delete('/files/delete', { data: { path } }),
  rename: (src: string, dest: string, overwrite: boolean = false) => client.post('/files/rename', { src, dest, overwrite }),
  move: (src: string, dest: string, overwrite: boolean = false) => client.post('/files/move', { src, dest, overwrite }),
  upload: (file: File, opts?: { subdir?: string; overwrite?: boolean }) => {
    const form = new FormData();
    form.append('file', file);
    if (opts?.subdir) form.append('subdir', opts.subdir);
    if (typeof opts?.overwrite !== 'undefined') form.append('overwrite', String(opts.overwrite));
    return client.post('/files/upload', form, {
      headers: { 'Content-Type': 'multipart/form-data' }
    });
    
  }
};
