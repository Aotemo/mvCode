import { useEffect, useState,useRef, type CSSProperties } from 'react';
import { message, Modal, Input, Tree,Dropdown, type TreeProps } from 'antd';
import { PanelLeftClose, PanelLeftOpen, FilePlus, FolderUp } from 'lucide-react';
import { filesApi } from '../api/request';
import PdfViewer from '../components/PdfViewer';
export default function FilesPage(){
    // 目录宽度调节
    const [sidebarWidth, setSidebarWidth] = useState(200); // 初始宽度
    const [isSidebarVisible, setIsSidebarVisible] = useState(true);
    const isResizing = useRef(false);
    const startX = useRef(0); // 记录X坐标
    const startWidth = useRef(0);

    // 鼠标移动
    const handleMouseMove = (e:MouseEvent) => {
        if(!isResizing.current) return

        const deltaX  = e.clientX - startX.current;
        const newWidth = startWidth.current + deltaX;

        if(newWidth > 150 && newWidth < 600){
            setSidebarWidth(newWidth);
        }
    }


    // 鼠标松开
    const handleMouseUp = () => {
        if(isResizing.current){
            isResizing.current = false;
            document.body.style.cursor = 'default';
        }
    }
    // 鼠标按下
    const handleMouseDown = (e: React.MouseEvent) => {
        e.preventDefault();
        isResizing.current = true;
        startX.current = e.clientX;
        startWidth.current = sidebarWidth;
        document.body.style.cursor = 'col-resize'; // 精准拖拽光标
    }

    useEffect(() => {
        window.addEventListener('mousemove', handleMouseMove);
        window.addEventListener('mouseup', handleMouseUp);
        return () => {
            window.removeEventListener('mousemove', handleMouseMove);
            window.removeEventListener('mouseup', handleMouseUp);
        };
    }, []);

    // 文件列表
    const [files, setFiles] = useState<Array<{path:string,size:number,mtime:number}>>([]);
    const [selected, setSelected] = useState<string>('');
    const [content, setContent] = useState<string>('');
    const [renamingKey, setRenamingKey] = useState<string | null>(null);
    const [renameValue, setRenameValue] = useState<string>('');

    const loadList = async () => {
        const { data } = await filesApi.list();
        setFiles(data.items);
    };

    // 选中文件加载内容
    const handleSelect: TreeProps['onSelect'] = async (keys, info) => {
        await saveIfDirty();
        const k = String(keys[0] || '');
        if (!k || !info.node.isLeaf) return;
        setSelected(k);
        
        // 如果是 PDF，跳过读取文本内容
        if (k.toLowerCase().endsWith('.pdf')) {
            setContent('');
            lastSaved.current = '';
            return;
        }

        const { data } = await filesApi.content(k);
        setContent(data.content);
        lastSaved.current = data.content;
    };
    const isPdf = selected.toLowerCase().endsWith('.pdf');

    // 文件自动保存
    const lastSaved = useRef<string>('');
    const isSaving = useRef<boolean>(false);

    const saveIfDirty = async () => {
    if (!selected) return;
    if (content === lastSaved.current) return;
    if (isSaving.current) return;
    isSaving.current = true;
    try {
        await filesApi.save(selected, content);
        lastSaved.current = content;
        message.success('已自动保存');
    } catch {
        message.error('自动保存失败');
    } finally {
        isSaving.current = false;
    }
    };


    // 按路径删除文件
    const deleteByKey = (key: string) => {
    Modal.confirm({
        title: '确认删除该文件？',
        onOk: async () => {
        await filesApi.remove(key);
        if (selected === key) {
            setSelected('');
            setContent('');
        }
        await loadList();
        message.success('已删除');
        }
    });
    };


    useEffect(() => { loadList(); }, []);

    // 文件上传
    const fileInputRef = useRef<HTMLInputElement>(null);
    const folderInputRef = useRef<HTMLInputElement>(null);
    const triggerFileUpload = () => fileInputRef.current?.click();
    const triggerFolderUpload = () => folderInputRef.current?.click();

    useEffect(() => {
        const el = folderInputRef.current;
        if (!el) return;
        el.setAttribute('webkitdirectory', '');
        el.setAttribute('directory', '');
    }, []);

    const extractStatus = (err: unknown): number | null => {
        if (!err || typeof err !== 'object') return null;
        const resp = (err as Record<string, unknown>)['response'];
        if (!resp || typeof resp !== 'object') return null;
        const status = (resp as Record<string, unknown>)['status'];
        return typeof status === 'number' ? status : null;
    };

    const extractDetail = (err: unknown): string | null => {
        if (!err || typeof err !== 'object') return null;
        const resp = (err as Record<string, unknown>)['response'];
        if (!resp || typeof resp !== 'object') return null;
        const data = (resp as Record<string, unknown>)['data'];
        if (!data || typeof data !== 'object') return null;
        const detail = (data as Record<string, unknown>)['detail'];
        return typeof detail === 'string' ? detail : null;
    };

    const onFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const list = Array.from(e.target.files || []);
        if (!list.length) return;
        const allowed = /\.(md|txt|json|pdf)$/i;
        let success = 0, skipped = 0, failed = 0;
        let first: string | null = null;

        for (const f of list) {
            const wf = f as File & { webkitRelativePath?: string };
            const rel = wf.webkitRelativePath || f.name;
            const parts = rel.split('/').filter(Boolean);
            const subdir = parts.slice(0, -1).join('/');
            if (!allowed.test(f.name)) { skipped++; continue; }
            try {
                await uploadFileResumable(f, subdir);
                success++;
                if (!first) first = (subdir ? subdir + '/' : '') + f.name;
                } catch (err: unknown) {
                const status = extractStatus(err);
                if (status === 409) skipped++; else failed++;
            }
        }

        await loadList();
        if (first) {
            setSelected(first);
            try {
            const { data } = await filesApi.content(first);
            setContent(data.content);
            } catch { void 0; }
        }
        message.success(`上传完成：成功 ${success}，跳过 ${skipped}，失败 ${failed}`);
        if (fileInputRef.current) fileInputRef.current.value = '';
        if (folderInputRef.current) folderInputRef.current.value = '';
    };

    // 单文件断点续传
    const CHUNK_SIZE = 1 * 1024 * 1024; // 1MB 每片
    const uploadFileResumable = async (file: File, subdir: string) => {
    // 1. 生成简单 ID (实际建议用 MD5)
    const fileId = `${file.name}-${file.size}-${file.lastModified}`;
    const totalChunks = Math.ceil(file.size / CHUNK_SIZE);
    
    // 2. 检查已上传的分片
    const { data: { uploaded } } = await filesApi.checkChunks(fileId);
    const uploadedSet = new Set(uploaded); 

    // 3. 循环分片上传
    for (let i = 0; i < totalChunks; i++) {
        if (uploadedSet.has(i)) continue;

        const start = i * CHUNK_SIZE;
        const end = Math.min(file.size, start + CHUNK_SIZE);
        const chunk = file.slice(start, end);

        const form = new FormData();
        form.append('file_id', fileId);
        form.append('index', i.toString());
        form.append('file', chunk);
        
        await filesApi.uploadChunk(form);
    }

    // 4. 合并分片
    return await filesApi.mergeChunks({
        file_id: fileId,
        filename: file.name,
        subdir,
        total_chunks: totalChunks
    });
    };


    // 扁平路径转树结构
    type TreeNode = { key: string; title: string; isLeaf?: boolean; children?: TreeNode[] };

    const buildTreeData = (paths: string[]): TreeNode[] => {
        const root: TreeNode = { key: '', title: '', children: [] };
        for (const p of paths) {
            const segs = p.split('/').filter(Boolean);
            let node: TreeNode = root;
            let acc = '';
            for (let i = 0; i < segs.length; i++) {
            const s = segs[i];
            acc = acc ? `${acc}/${s}` : s;
            node.children = node.children || [];
            let next = node.children.find((n) => n.title === s);
            if (!next) {
                next = { title: s, key: acc, children: [] };
                node.children.push(next);
            }
            node = next;
            }
            node.isLeaf = true;
            node.children = undefined;
        }
        return root.children || [];
    };

    const treeData = buildTreeData(files.map(f => f.path));

    // 文件拖拽
    const handleDrop: TreeProps['onDrop'] = async (info) => {
    const dragKey = String(info.dragNode.key);
    const dropKey = String(info.node.key);
    const targetIsFolder = !info.node.isLeaf;

    // 仅允许拖到文件夹上（不支持 gap 作为同级放置）
    if (info.dropToGap || !targetIsFolder) return;

    const name = dragKey.split('/').pop()!;
    const dest = dropKey ? `${dropKey}/${name}` : name;

    try {
        await filesApi.move(dragKey, dest, false);
        message.success('移动成功');
        await loadList();
        setSelected(dest);
        const { data } = await filesApi.content(dest);
        setContent(data.content);
    } catch (err: unknown) {
        message.error(extractDetail(err) || '移动失败');
    }
    };

    // 文件重命名
    const beginRename = (key: string) => {
        setRenamingKey(key);
        const parts = key.split('/'); 
        setRenameValue(parts[parts.length - 1] || key);
    };

    const commitRename = async (key: string, isLeaf?: boolean) => {
        const name = renameValue.trim();
        if (!name) { setRenamingKey(null); return; }
        if (!isLeaf && (name.includes('/') || name.includes('\\'))) { message.error('名称无效'); return; }
        const parent = key.split('/').slice(0, -1).join('/');
        const dest = parent ? `${parent}/${name}` : name;
        if (isLeaf && !/\.(md|txt|json|pdf)$/i.test(dest)) { message.error('文件扩展名需为 md/txt/json/pdf'); return; }
        const prevSelected = selected;
        try {
            await filesApi.rename(key, dest, false);
            await loadList();
            if (isLeaf) {
                if (prevSelected === key) {
                    setSelected(dest);
                    const { data } = await filesApi.content(dest);
                    setContent(data.content);
                }
            } else {
                if (prevSelected && prevSelected.startsWith(key + '/')) {
                    const nextSel = dest + prevSelected.slice(key.length);
                    setSelected(nextSel);
                    try {
                        const { data } = await filesApi.content(nextSel);
                        setContent(data.content);
                    } catch { void 0; }
                }
            }
            message.success('重命名成功');
        } catch (err: unknown) {
            message.error(extractDetail(err) || '重命名失败');
        } finally {
            setRenamingKey(null);
        }
    };

    const titleRender: TreeProps['titleRender'] = (node) => {
        const isEditing = renamingKey === String(node.key);
        if (isEditing) {
            return (
            <div className="flex items-center gap-2">
                <Input
                size="small"
                autoFocus
                value={renameValue}
                onChange={(e) => setRenameValue(e.target.value)}
                onPressEnter={() => commitRename(String(node.key), node.isLeaf)}
                onBlur={() => commitRename(String(node.key), node.isLeaf)}
                />
            </div>
            );
        }
        const items = [
            { key: 'rename', label: '重命名' },
            { key: 'delete', label: '删除', danger: true, disabled: !node.isLeaf },
        ];

        return (
            <div className="group flex items-center justify-between w-full">
            <span className="truncate">{String(node.title)}</span>
            <Dropdown
                menu={{
                items,
                onClick: ({ key, domEvent }) => {
                    domEvent.stopPropagation();
                    if (key === 'rename') beginRename(String(node.key));
                    if (key === 'delete') deleteByKey(String(node.key));
                },
                }}
                trigger={['click']}
            >
                <button
                onClick={(e) => e.stopPropagation()}
                className="ml-2 px-1 rounded text-gray-500 hover:text-gray-800 hover:bg-gray-100 opacity-0 group-hover:opacity-100"
                >
                …
                </button>
            </Dropdown>
            </div>
        );
    };

return (
    <div className="flex h-[calc(100vh-100px)] gap-0 relative overflow-hidden">
        {/* 左侧目录栏 */}
        <div 
            style={{ width: isSidebarVisible ? sidebarWidth : 0 }}
            className={`bg-white shadow-sm flex-shrink-0 overflow-hidden transition-[width] duration-300 ease-in-out relative flex flex-col`}
        >
            <div className="p-3 overflow-auto flex-1">
                <div className="flex items-center justify-between">
                    {/* 收缩展开目录栏 */}
                    <button 
                        onClick={() => setIsSidebarVisible(!isSidebarVisible)}
                        className={`transition-all duration-300 bg-white border shadow-sm rounded-full p-1 hover:bg-gray-100 ${isSidebarVisible ? 'left-[calc(var(--sidebar-width)-12px)]' : 'left-2'}`}
                        style={{ '--sidebar-width': `${sidebarWidth}px` } as CSSProperties}
                    >
                        {isSidebarVisible ? <PanelLeftClose size={16} /> : <PanelLeftOpen size={16} />}
                    </button>
                </div>
                <div className="flex justify-end items-center mb-2">
                    <Dropdown
                        menu={{
                            items: [
                                { key: 'file', icon: <FilePlus size={14} />, label: '上传文件', onClick: triggerFileUpload },
                                { key: 'folder', icon: <FolderUp size={14} />, label: '上传文件夹', onClick: triggerFolderUpload },
                            ]
                        }}
                        trigger={['click']}
                    >
                        <button className="text-gray-800 px-2 py-1 rounded hover:bg-gray-100 transition-all text-lg font-bold">
                            +
                        </button>
                    </Dropdown>
                </div>
                <Tree
                treeData={treeData}
                selectedKeys={selected ? [selected] : []}
                onSelect={handleSelect}
                titleRender={titleRender}
                draggable={{ icon: false }}
                blockNode
                onDrop={handleDrop}
                expandAction="click" 
                />
            </div>
        </div>

        {/* 拖拽调节条 */}
        {isSidebarVisible && (
            <div
                className="w-1 cursor-col-resize hover:bg-blue-400 transition-colors active:bg-blue-600 z-10"
                onMouseDown={handleMouseDown}
            />
        )}

        {/* 右侧内容区 */}
        <div className="flex-1 bg-white shadow-sm p-3 min-w-0 overflow-auto">
            <div className="flex justify-between mb-2">
                <div className="font-mono text-sm">{selected || '未选择文件'}</div>
                
                
            </div>

            
            {isPdf ? (
                <PdfViewer url={filesApi.rawUrl(selected)} />
                ) : (
                <textarea
                    className="w-full min-h-[520px] px-8 py-6 leading-7 text-[15px] outline-none"
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                    onBlur={() => saveIfDirty()}
                    placeholder="在这里编辑内容…"
                />
            )}
        </div>

        {/* 隐藏的文件上传输入框 */}
        <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={onFilesSelected}
        />

        <input
        ref={folderInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={onFilesSelected}
        />
    </div>
)
};
