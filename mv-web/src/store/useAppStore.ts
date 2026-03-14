import { create } from 'zustand';

// 定义状态类型
interface AppState{
    activeServer:'server210'|'server58';
    setActiveServer:(server:AppState['activeServer']) => void;

    latestOptimization:{
        viewSql:string;
        metrics:{
            before:number,
            after:number,
        }|null;
    }|null;
    setOptimizationResult:(result:AppState['latestOptimization'])=>void;

    isSidebarOpen:boolean;
    toggleSidebar:()=>void;
}

export const useAppStore = create<AppState>((set)=>({
    activeServer:'server210',
    latestOptimization:null,
    isSidebarOpen:true,

    setActiveServer:(server) =>set({activeServer:server}),
    setOptimizationResult:(result) =>set({latestOptimization:result}),
    toggleSidebar:() =>set((state)=>({isSidebarOpen:!state.isSidebarOpen})),
}))
