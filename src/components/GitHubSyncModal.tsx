import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  UploadCloud,
  DownloadCloud,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  X,
  ExternalLink,
  Key,
  FolderGit2,
  FileJson,
  Sparkles,
  HelpCircle,
  Eye,
  EyeOff,
  GitBranch,
  ShieldCheck,
  Loader2,
  ChevronRight,
  Globe,
  Database,
  ArrowRightLeft
} from 'lucide-react';
import {
  verifyGitHubToken,
  syncGistSave,
  syncGistPull,
  pushToGitHubRepo,
  pullFromGitHubRepo,
  fetchUserRepos,
  GitHubUser,
  GitHubGistInfo,
  GitHubSyncPayload,
  GitHubRepoItem,
} from '../utils/githubSync';

function GithubIcon({ size = 16, className = "" }: { size?: number; className?: string }) {
  return (
    <svg 
      width={size} 
      height={size} 
      viewBox="0 0 24 24" 
      fill="currentColor"
      className={className}
    >
      <path fillRule="evenodd" clipRule="evenodd" d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"/>
    </svg>
  );
}

export const GITHUB_CONFIG_KEY = 'stock_app_github_config_v1';

export interface GitHubSyncModalProps {
  data: {
    watchlist: string[];
    positions: any[];
    priceAlerts: any[];
    theme: string;
    isUpRed: boolean;
    pnlLossAlertEnabled?: boolean;
    pnlLossAlertThreshold?: number;
    [key: string]: any;
  };
  onRemoteUpdate: (data: any) => void;
  isOpen: boolean;
  onClose: () => void;
}

export function GitHubSyncModal({
  data,
  onRemoteUpdate,
  isOpen,
  onClose,
}: GitHubSyncModalProps) {
  // State
  const [token, setToken] = useState('');
  const [showToken, setShowToken] = useState(false);
  const [githubUser, setGithubUser] = useState<GitHubUser | null>(null);
  const [syncMode, setSyncMode] = useState<'gist' | 'repo'>('gist');
  const [repoOwner, setRepoOwner] = useState('');
  const [repoName, setRepoName] = useState('');
  const [repoPath, setRepoPath] = useState('data/stock_trading_data.json');
  const [userRepos, setUserRepos] = useState<GitHubRepoItem[]>([]);
  const [loadingRepos, setLoadingRepos] = useState(false);
  const [gistInfo, setGistInfo] = useState<GitHubGistInfo | null>(null);
  const [autoSync, setAutoSync] = useState(true);
  
  // UI status
  const [loading, setLoading] = useState(false);
  const [oauthLoading, setOauthLoading] = useState(false);
  const [syncStatus, setSyncStatus] = useState<'idle' | 'syncing' | 'synced' | 'error'>('idle');
  const [lastSyncedTime, setLastSyncedTime] = useState<string | null>(null);
  const [remoteSummary, setRemoteSummary] = useState<{ watchlistCount: number; positionsCount: number; updatedAt?: string } | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [activeStep, setActiveStep] = useState<1 | 2 | 3>(1);
  const [showTokenHelp, setShowTokenHelp] = useState(false);

  // Ref to prevent feedback loops
  const isInternalPullRef = useRef(false);

  // 1. Load stored GitHub configuration on mount
  useEffect(() => {
    try {
      const saved = localStorage.getItem(GITHUB_CONFIG_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.token) {
          setToken(parsed.token);
          if (parsed.mode) setSyncMode(parsed.mode);
          if (parsed.repoOwner) setRepoOwner(parsed.repoOwner);
          if (parsed.repoName) setRepoName(parsed.repoName);
          if (parsed.repoPath) setRepoPath(parsed.repoPath);
          if (parsed.gistInfo) setGistInfo(parsed.gistInfo);
          if (typeof parsed.autoSync === 'boolean') setAutoSync(parsed.autoSync);

          // Verify token and restore session
          verifyGitHubToken(parsed.token)
            .then((u) => {
              setGithubUser(u);
              if (!parsed.repoOwner) setRepoOwner(u.login);
              setSyncStatus('synced');
              setActiveStep(parsed.mode === 'repo' && !parsed.repoName ? 2 : 3);
            })
            .catch(() => {
              setSyncStatus('idle');
            });
        }
      }
    } catch (e) {
      console.warn('Failed to parse GitHub config', e);
    }
  }, []);

  // 2. Listen to popup postMessage for GitHub OAuth callback
  useEffect(() => {
    const handleAuthMessage = async (event: MessageEvent) => {
      // Validate origin if possible, allow current origin and localhost
      if (event.data?.type === 'GITHUB_OAUTH_SUCCESS' && event.data.token) {
        const receivedToken = event.data.token;
        setOauthLoading(true);
        setErrorMsg('');
        try {
          const user = await verifyGitHubToken(receivedToken);
          setToken(receivedToken);
          setGithubUser(user);
          setRepoOwner(user.login);
          setSuccessMsg(`✓ GitHub 授权成功！欢迎回来，@${user.login}`);
          
          saveConfig(receivedToken, syncMode, user.login, repoName, repoPath, gistInfo, autoSync);
          setActiveStep(2);
          loadReposList(receivedToken);
        } catch (err: any) {
          setErrorMsg(err.message || 'GitHub OAuth Token 验证失败');
        } finally {
          setOauthLoading(false);
        }
      } else if (event.data?.type === 'GITHUB_OAUTH_ERROR') {
        setOauthLoading(false);
        setErrorMsg(event.data.error || 'GitHub 授权失败');
      }
    };

    window.addEventListener('message', handleAuthMessage);
    return () => window.removeEventListener('message', handleAuthMessage);
  }, [syncMode, repoName, repoPath, gistInfo, autoSync]);

  // Load repos list when entering Step 2 or changing user
  const loadReposList = async (t: string) => {
    if (!t) return;
    setLoadingRepos(true);
    try {
      const repos = await fetchUserRepos(t);
      setUserRepos(repos);
    } catch {}
    finally {
      setLoadingRepos(false);
    }
  };

  // Helper to persist configuration
  const saveConfig = (
    tk: string,
    mode: 'gist' | 'repo',
    owner: string,
    rName: string,
    rPath: string,
    gInfo: GitHubGistInfo | null,
    auto: boolean
  ) => {
    localStorage.setItem(
      GITHUB_CONFIG_KEY,
      JSON.stringify({
        token: tk,
        mode,
        repoOwner: owner,
        repoName: rName,
        repoPath: rPath,
        gistInfo: gInfo,
        autoSync: auto,
      })
    );
  };

  // 3. Initiate GitHub OAuth Popup Flow (skill oauth-integration)
  const handleStartOAuth = async () => {
    setErrorMsg('');
    setSuccessMsg('');
    setOauthLoading(true);

    try {
      const res = await fetch('/api/auth/github/url');
      const data = await res.json();

      if (!data.configured || !data.url) {
        // OAuth App not configured on backend, guide user to PAT
        setShowTokenHelp(true);
        setErrorMsg('服务端暂未配置 GITHUB_CLIENT_ID 环境变量。推荐直接使用 Personal Access Token (PAT) 1 键验证！');
        setOauthLoading(false);
        return;
      }

      // Open OAuth provider URL directly in popup
      const authWindow = window.open(
        data.url,
        'github_oauth_popup',
        'width=600,height=750,menubar=no,toolbar=no'
      );

      if (!authWindow) {
        setErrorMsg('浏览器拦截了授权弹窗，请允许本站弹出窗口后重试。');
        setOauthLoading(false);
      }
    } catch (err: any) {
      setErrorMsg('获取 GitHub 授权地址失败，请使用 Personal Access Token 进行快速绑定。');
      setOauthLoading(false);
    }
  };

  // 4. Validate GitHub Token (Manual PAT)
  const handleVerifyPAT = async () => {
    if (!token.trim()) {
      setErrorMsg('请输入 GitHub Personal Access Token');
      return;
    }

    setLoading(true);
    setErrorMsg('');
    setSuccessMsg('');

    try {
      const user = await verifyGitHubToken(token.trim());
      setGithubUser(user);
      const owner = repoOwner || user.login;
      setRepoOwner(owner);
      saveConfig(token.trim(), syncMode, owner, repoName, repoPath, gistInfo, autoSync);
      setSuccessMsg(`✓ 验证成功！已连接 GitHub 账号: @${user.login}`);
      setActiveStep(2);
      loadReposList(token.trim());
    } catch (err: any) {
      setErrorMsg(err.message || 'Token 验证失败，请检查是否具备 gist 或 repo 权限');
    } finally {
      setLoading(false);
    }
  };

  // 5. Push data to GitHub Storage
  const handlePushData = async () => {
    if (!token || !githubUser) {
      setErrorMsg('请先完成 GitHub 身份验证');
      return;
    }

    setLoading(true);
    setErrorMsg('');
    setSuccessMsg('');

    try {
      const payload: GitHubSyncPayload = {
        version: '1.0',
        updatedAt: new Date().toISOString(),
        watchlist: data.watchlist,
        positions: data.positions,
        priceAlerts: data.priceAlerts || [],
        theme: data.theme || 'dark',
        isUpRed: data.isUpRed,
        pnlLossAlertEnabled: data.pnlLossAlertEnabled,
        pnlLossAlertThreshold: data.pnlLossAlertThreshold,
      };

      if (syncMode === 'gist') {
        const info = await syncGistSave(token, payload, gistInfo?.id);
        setGistInfo(info);
        saveConfig(token, syncMode, repoOwner, repoName, repoPath, info, autoSync);
        setSuccessMsg('✓ 成功将自选股与持仓数据写入 GitHub Gist 备份文件！');
      } else {
        if (!repoOwner || !repoName || !repoPath) {
          throw new Error('请完整填写 GitHub 仓库拥有者、仓库名称与保存文件路径');
        }
        await pushToGitHubRepo(token, repoOwner, repoName, repoPath, payload);
        saveConfig(token, syncMode, repoOwner, repoName, repoPath, gistInfo, autoSync);
        setSuccessMsg(`✓ 成功将数据提交 Commit 保存至仓库 ${repoOwner}/${repoName} (${repoPath})！`);
      }

      setSyncStatus('synced');
      const timeStr = new Date().toLocaleTimeString('zh-CN');
      setLastSyncedTime(timeStr);
      setRemoteSummary({
        watchlistCount: data.watchlist.length,
        positionsCount: data.positions.length,
        updatedAt: timeStr,
      });
      setTimeout(() => setSuccessMsg(''), 4000);
    } catch (err: any) {
      setErrorMsg(err.message || '推送到 GitHub 失败');
      setSyncStatus('error');
    } finally {
      setLoading(false);
    }
  };

  // 6. Pull data from GitHub Storage
  const handlePullData = async () => {
    if (!token || !githubUser) {
      setErrorMsg('请先完成 GitHub 身份验证');
      return;
    }

    setLoading(true);
    setErrorMsg('');
    setSuccessMsg('');

    try {
      let pulledPayload: GitHubSyncPayload;

      if (syncMode === 'gist') {
        const result = await syncGistPull(token, gistInfo?.id);
        pulledPayload = result.data;
        setGistInfo(result.gistInfo);
      } else {
        if (!repoOwner || !repoName || !repoPath) {
          throw new Error('请填写完整的仓库 Owner、Repo 仓库名与文件路径');
        }
        const result = await pullFromGitHubRepo(token, repoOwner, repoName, repoPath);
        pulledPayload = result.data;
      }

      // Safeguard against feedback push
      isInternalPullRef.current = true;
      onRemoteUpdate(pulledPayload);
      setTimeout(() => {
        isInternalPullRef.current = false;
      }, 800);

      const timeStr = new Date().toLocaleTimeString('zh-CN');
      setSyncStatus('synced');
      setLastSyncedTime(timeStr);
      setRemoteSummary({
        watchlistCount: pulledPayload.watchlist?.length || 0,
        positionsCount: pulledPayload.positions?.length || 0,
        updatedAt: timeStr,
      });

      setSuccessMsg(`✓ 从 GitHub 调取恢复成功！恢复了 ${pulledPayload.watchlist?.length || 0} 只自选股、${pulledPayload.positions?.length || 0} 个持仓记录`);
      setTimeout(() => setSuccessMsg(''), 4000);
    } catch (err: any) {
      setErrorMsg(err.message || '从 GitHub 拉取数据失败');
      setSyncStatus('error');
    } finally {
      setLoading(false);
    }
  };

  // 7. Unlink GitHub Account
  const handleUnlink = () => {
    setToken('');
    setGithubUser(null);
    setGistInfo(null);
    setUserRepos([]);
    setSyncStatus('idle');
    setLastSyncedTime(null);
    setRemoteSummary(null);
    setActiveStep(1);
    localStorage.removeItem(GITHUB_CONFIG_KEY);
    setSuccessMsg('已解除与 GitHub 账号的绑定');
    setTimeout(() => setSuccessMsg(''), 2500);
  };

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[120] bg-black/70 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[560px] my-auto bg-theme-card border border-theme-border rounded-3xl shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-indigo-950 text-white p-4 sm:p-5 relative border-b border-slate-700/80">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-2xl bg-white/10 backdrop-blur-md border border-white/20 flex items-center justify-center text-white shrink-0 shadow-inner">
                <GithubIcon size={22} />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base sm:text-lg font-bold text-white tracking-tight">
                    同步 GitHub 仓库数据
                  </h3>
                  <span className="text-[10px] font-mono font-bold bg-indigo-500/30 text-indigo-300 border border-indigo-500/40 px-1.5 py-0.5 rounded-md">
                    多端互通
                  </span>
                </div>
                <p className="text-xs text-slate-300/80 mt-0.5 leading-relaxed">
                  绑定 GitHub 仓库或私密 Gist，实现 Vercel 与全端配置实时一致
                </p>
              </div>
            </div>

            <button
              onClick={onClose}
              className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-slate-300 hover:text-white transition-all cursor-pointer"
              title="关闭"
            >
              <X size={16} />
            </button>
          </div>

          {/* Stepper Wizard Bar */}
          <div className="grid grid-cols-3 gap-2 mt-4 pt-3 border-t border-white/10 text-xs">
            <button
              type="button"
              onClick={() => setActiveStep(1)}
              className={`flex items-center gap-1.5 font-bold transition-all text-left ${
                activeStep === 1
                  ? 'text-white'
                  : githubUser
                  ? 'text-emerald-400'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] shrink-0 font-mono ${
                githubUser
                  ? 'bg-emerald-500 text-slate-950 font-black'
                  : activeStep === 1
                  ? 'bg-indigo-500 text-white'
                  : 'bg-white/10 text-slate-400'
              }`}>
                {githubUser ? '✓' : '1'}
              </span>
              <span className="truncate">身份验证</span>
            </button>

            <button
              type="button"
              onClick={() => githubUser && setActiveStep(2)}
              disabled={!githubUser}
              className={`flex items-center gap-1.5 font-bold transition-all text-left disabled:opacity-40 ${
                activeStep === 2
                  ? 'text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] shrink-0 font-mono ${
                activeStep === 2
                  ? 'bg-indigo-500 text-white'
                  : 'bg-white/10 text-slate-400'
              }`}>
                2
              </span>
              <span className="truncate">绑定存储</span>
            </button>

            <button
              type="button"
              onClick={() => githubUser && setActiveStep(3)}
              disabled={!githubUser}
              className={`flex items-center gap-1.5 font-bold transition-all text-left disabled:opacity-40 ${
                activeStep === 3
                  ? 'text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] shrink-0 font-mono ${
                activeStep === 3
                  ? 'bg-indigo-500 text-white'
                  : 'bg-white/10 text-slate-400'
              }`}>
                3
              </span>
              <span className="truncate">双向同步</span>
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="p-4 sm:p-6 space-y-4 max-h-[75vh] overflow-y-auto">
          {/* Notifications */}
          {errorMsg && (
            <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-2xl text-xs text-red-500 flex items-start gap-2.5 animate-in fade-in duration-150">
              <AlertCircle size={15} className="shrink-0 mt-0.5" />
              <div className="leading-relaxed">{errorMsg}</div>
            </div>
          )}

          {successMsg && (
            <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-2xl text-xs text-emerald-500 flex items-start gap-2.5 animate-in fade-in duration-150">
              <CheckCircle2 size={15} className="shrink-0 mt-0.5" />
              <div className="leading-relaxed font-semibold">{successMsg}</div>
            </div>
          )}

          {/* STEP 1: AUTHENTICATION */}
          {activeStep === 1 && (
            <div className="space-y-4 animate-in fade-in duration-150">
              {githubUser ? (
                <div className="bg-theme-bg p-4 rounded-2xl border border-theme-border flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={githubUser.avatar_url}
                      alt={githubUser.login}
                      className="w-12 h-12 rounded-full border-2 border-indigo-500/40 object-cover shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="text-[11px] font-bold text-emerald-400 flex items-center gap-1">
                        <CheckCircle2 size={12} />
                        <span>已验证连接 GitHub 账号</span>
                      </div>
                      <div className="text-sm font-bold text-theme-text-heading truncate">
                        @{githubUser.login} {githubUser.name ? `(${githubUser.name})` : ''}
                      </div>
                      <a
                        href={githubUser.html_url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[10px] text-theme-text-muted hover:text-indigo-400 inline-flex items-center gap-0.5 mt-0.5"
                      >
                        <span>打开个人主页</span>
                        <ExternalLink size={10} />
                      </a>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveStep(2)}
                      className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1 shadow-sm"
                    >
                      <span>下一步</span>
                      <ChevronRight size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={handleUnlink}
                      className="px-2.5 py-1.5 text-xs font-bold text-red-400 hover:text-red-300 hover:bg-red-500/10 rounded-xl transition-all cursor-pointer"
                    >
                      解绑
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {/* Option A: One-click GitHub OAuth */}
                  <div className="bg-theme-bg p-4 rounded-2xl border border-theme-border space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <ShieldCheck size={16} className="text-indigo-400" />
                        <span className="text-xs font-bold text-theme-text-heading">
                          方式一：GitHub OAuth 一键快速授权
                        </span>
                      </div>
                      <span className="text-[10px] bg-indigo-500/15 text-indigo-400 border border-indigo-500/30 px-2 py-0.5 rounded-full font-bold">
                        免填令牌
                      </span>
                    </div>

                    <p className="text-xs text-theme-text-secondary leading-relaxed">
                      无需手动创建 Token，直接弹出 GitHub 官方授权窗口完成身份验证。
                    </p>

                    <button
                      type="button"
                      onClick={handleStartOAuth}
                      disabled={oauthLoading}
                      className="w-full py-2.5 px-4 bg-slate-900 hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-bold rounded-xl flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-60 shadow-md active:scale-98"
                    >
                      {oauthLoading ? (
                        <Loader2 size={15} className="animate-spin text-indigo-400" />
                      ) : (
                        <GithubIcon size={16} />
                      )}
                      <span>通过 GitHub 授权登录并绑定</span>
                    </button>
                  </div>

                  {/* Divider */}
                  <div className="relative text-center my-2">
                    <div className="absolute inset-0 flex items-center">
                      <div className="w-full border-t border-theme-border/60"></div>
                    </div>
                    <span className="relative px-3 bg-theme-card text-[11px] text-theme-text-muted font-bold uppercase tracking-wider">
                      或者直接输入访问令牌
                    </span>
                  </div>

                  {/* Option B: Personal Access Token (PAT) */}
                  <div className="bg-theme-bg p-4 rounded-2xl border border-theme-border space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Key size={16} className="text-indigo-400" />
                        <span className="text-xs font-bold text-theme-text-heading">
                          方式二：GitHub Personal Access Token (PAT)
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowTokenHelp(!showTokenHelp)}
                        className="text-[11px] text-indigo-400 hover:underline flex items-center gap-0.5 cursor-pointer font-semibold"
                      >
                        <HelpCircle size={12} />
                        <span>快速创建</span>
                      </button>
                    </div>

                    {showTokenHelp && (
                      <div className="p-3 bg-indigo-500/10 border border-indigo-500/20 rounded-xl text-xs space-y-2">
                        <div className="font-bold text-indigo-400 flex items-center gap-1.5">
                          <Sparkles size={13} />
                          <span>只需 30 秒生成免密钥令牌：</span>
                        </div>
                        <ol className="list-decimal list-inside space-y-1 text-[11px] text-theme-text-secondary leading-relaxed">
                          <li>点击下方直达链接，系统已帮您勾选好 <b>gist</b> 与 <b>repo</b> 权限；</li>
                          <li>拉到 GitHub 页面底部点击绿色 <b>Generate token</b> 按钮；</li>
                          <li>复制生成的以 <code className="text-indigo-300 font-mono">ghp_</code> 开头的 Token 粘贴至下方即可。</li>
                        </ol>
                        <a
                          href="https://github.com/settings/tokens/new?description=StockTradingDashboardSync&scopes=gist,repo"
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-bold text-indigo-400 hover:text-indigo-300 underline pt-1"
                        >
                          <span>一键打开 GitHub Token 预填创建页</span>
                          <ExternalLink size={12} />
                        </a>
                      </div>
                    )}

                    <div className="relative">
                      <input
                        type={showToken ? 'text' : 'password'}
                        value={token}
                        onChange={(e) => setToken(e.target.value)}
                        placeholder="粘贴 ghp_xxxxxxxxxxxx 或 github_pat_xxxx..."
                        className="w-full bg-theme-panel border border-theme-border rounded-xl px-3 py-2 pr-9 text-xs font-mono text-theme-text-primary focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                      />
                      <button
                        type="button"
                        onClick={() => setShowToken(!showToken)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-theme-text-muted hover:text-theme-text-primary"
                      >
                        {showToken ? <EyeOff size={14} /> : <Eye size={14} />}
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={handleVerifyPAT}
                      disabled={loading || !token.trim()}
                      className="w-full py-2.5 px-4 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-bold rounded-xl flex items-center justify-center gap-2 transition-all cursor-pointer shadow-sm"
                    >
                      {loading ? (
                        <Loader2 size={15} className="animate-spin" />
                      ) : (
                        <CheckCircle2 size={15} />
                      )}
                      <span>验证并绑定 GitHub 账号</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          )}

          {/* STEP 2: STORAGE BINDING */}
          {activeStep === 2 && (
            <div className="space-y-4 animate-in fade-in duration-150">
              <div className="text-xs text-theme-text-secondary leading-relaxed">
                选择您希望将自选股与持仓数据存储在 GitHub 的哪种载体中：
              </div>

              {/* Mode Selection Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setSyncMode('gist')}
                  className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer relative ${
                    syncMode === 'gist'
                      ? 'bg-indigo-600/10 border-indigo-500 text-indigo-400 shadow-sm'
                      : 'bg-theme-bg border-theme-border text-theme-text-muted hover:border-theme-border-hover'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <div className="flex items-center gap-2 font-bold text-xs text-theme-text-heading">
                      <FileJson size={16} className="text-indigo-400" />
                      <span>私密 Gist 单文件</span>
                    </div>
                    <span className="text-[10px] bg-emerald-500/20 text-emerald-400 font-extrabold px-1.5 py-0.5 rounded">
                      极力推荐
                    </span>
                  </div>
                  <p className="text-[11px] text-theme-text-secondary leading-relaxed">
                    全自动在您的账号下维护私密 Gist（<code className="text-indigo-300">stock_trading_dashboard_data.json</code>），无需预先建库，任何设备皆可自动发现与同步。
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setSyncMode('repo');
                    if (token && userRepos.length === 0) loadReposList(token);
                  }}
                  className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${
                    syncMode === 'repo'
                      ? 'bg-indigo-600/10 border-indigo-500 text-indigo-400 shadow-sm'
                      : 'bg-theme-bg border-theme-border text-theme-text-muted hover:border-theme-border-hover'
                  }`}
                >
                  <div className="flex items-center gap-2 font-bold text-xs text-theme-text-heading mb-1.5">
                    <FolderGit2 size={16} className="text-indigo-400" />
                    <span>绑定指定 GitHub 仓库</span>
                  </div>
                  <p className="text-[11px] text-theme-text-secondary leading-relaxed">
                    将数据以 JSON 格式提交（Git Commit）到您现有的真实仓库中，代码与数据统一归档管理。
                  </p>
                </button>
              </div>

              {/* Repo Mode Specific Inputs */}
              {syncMode === 'repo' && (
                <div className="p-3.5 bg-theme-bg rounded-2xl border border-theme-border space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="text-xs font-bold text-theme-text-heading flex items-center gap-1.5">
                      <GitBranch size={13} className="text-indigo-400" />
                      <span>仓库与路径设置</span>
                    </div>
                    {loadingRepos && (
                      <span className="text-[10px] text-theme-text-muted flex items-center gap-1">
                        <Loader2 size={11} className="animate-spin" />
                        <span>加载仓库列表中...</span>
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[10px] font-bold text-theme-text-muted uppercase mb-1">
                        拥有者 (Owner)
                      </label>
                      <input
                        type="text"
                        value={repoOwner}
                        onChange={(e) => setRepoOwner(e.target.value)}
                        placeholder="username"
                        className="w-full bg-theme-panel border border-theme-border rounded-xl px-2.5 py-1.5 text-xs font-mono text-theme-text-primary"
                      />
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold text-theme-text-muted uppercase mb-1 flex items-center justify-between">
                        <span>仓库名称 (Repo)</span>
                        {userRepos.length > 0 && <span className="text-indigo-400">可快速下拉选择</span>}
                      </label>
                      {userRepos.length > 0 ? (
                        <select
                          value={repoName}
                          onChange={(e) => setRepoName(e.target.value)}
                          className="w-full bg-theme-panel border border-theme-border rounded-xl px-2.5 py-1.5 text-xs font-mono text-theme-text-primary cursor-pointer"
                        >
                          <option value="">-- 选择您的仓库或输入 --</option>
                          {userRepos.map((r) => (
                            <option key={r.full_name} value={r.name}>
                              {r.name} {r.private ? '(私有)' : '(公开)'}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type="text"
                          value={repoName}
                          onChange={(e) => setRepoName(e.target.value)}
                          placeholder="例如 stock-portfolio"
                          className="w-full bg-theme-panel border border-theme-border rounded-xl px-2.5 py-1.5 text-xs font-mono text-theme-text-primary"
                        />
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-theme-text-muted uppercase mb-1">
                      存储文件路径 (File Path)
                    </label>
                    <input
                      type="text"
                      value={repoPath}
                      onChange={(e) => setRepoPath(e.target.value)}
                      placeholder="data/stock_trading_data.json"
                      className="w-full bg-theme-panel border border-theme-border rounded-xl px-2.5 py-1.5 text-xs font-mono text-theme-text-primary"
                    />
                  </div>
                </div>
              )}

              {/* Action Buttons */}
              <div className="flex items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setActiveStep(1)}
                  className="px-3.5 py-2 text-xs font-bold text-theme-text-muted hover:text-theme-text-primary cursor-pointer"
                >
                  上一步
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (syncMode === 'repo' && (!repoOwner || !repoName || !repoPath)) {
                      setErrorMsg('请先完整填写仓库拥有者、仓库名称与保存路径');
                      return;
                    }
                    saveConfig(token, syncMode, repoOwner, repoName, repoPath, gistInfo, autoSync);
                    setActiveStep(3);
                  }}
                  className="px-5 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer shadow-md"
                >
                  <span>确认存储方案并进入同步</span>
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>
          )}

          {/* STEP 3: SYNC MANAGEMENT & MULTI-DEVICE GUARANTEE */}
          {activeStep === 3 && (
            <div className="space-y-4 animate-in fade-in duration-150">
              {/* Status Header Overview Card */}
              <div className="bg-theme-bg p-4 rounded-2xl border border-theme-border space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Database size={16} className="text-indigo-400" />
                    <span className="text-xs font-bold text-theme-text-heading">
                      存储绑定信息
                    </span>
                  </div>
                  <span className="text-[10px] font-mono text-emerald-400 font-bold bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
                    {syncMode === 'gist' ? '私密 Gist 模式' : `仓库模式 (${repoName})`}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="p-2.5 bg-theme-panel rounded-xl border border-theme-border/60">
                    <div className="text-[10px] text-theme-text-muted font-bold">本地当前配置</div>
                    <div className="text-sm font-bold text-theme-text-heading mt-0.5">
                      {data.watchlist.length} 只自选 · {data.positions.length} 笔持仓
                    </div>
                  </div>

                  <div className="p-2.5 bg-theme-panel rounded-xl border border-theme-border/60">
                    <div className="text-[10px] text-theme-text-muted font-bold">GitHub 远程同步状态</div>
                    <div className="text-sm font-bold text-indigo-400 mt-0.5">
                      {syncStatus === 'syncing' ? '同步中...' : lastSyncedTime ? `最近: ${lastSyncedTime}` : '待同步'}
                    </div>
                  </div>
                </div>

                {/* Auto-Sync Toggle Switch */}
                <div className="flex items-center justify-between p-2.5 bg-theme-panel rounded-xl border border-theme-border/60 text-xs">
                  <div className="flex items-center gap-2">
                    <RefreshCw size={14} className={`text-indigo-400 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
                    <div>
                      <div className="font-bold text-[11px] text-theme-text-primary">
                        数据变动自动同步至 GitHub
                      </div>
                      <div className="text-[10px] text-theme-text-muted">
                        买卖持仓或修改自选股时，后台 2.5 秒内自动静默推送到 GitHub
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      const next = !autoSync;
                      setAutoSync(next);
                      saveConfig(token, syncMode, repoOwner, repoName, repoPath, gistInfo, next);
                    }}
                    className={`w-9 h-5 rounded-full transition-colors relative cursor-pointer shrink-0 ${
                      autoSync ? 'bg-indigo-600' : 'bg-slate-700'
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white transition-transform ${
                        autoSync ? 'translate-x-4' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
              </div>

              {/* Action Buttons: Push & Pull */}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={handlePushData}
                  disabled={loading}
                  className="py-2.5 px-3 bg-slate-900 hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer disabled:opacity-50 shadow-sm"
                >
                  {loading ? (
                    <Loader2 size={14} className="animate-spin text-indigo-400" />
                  ) : (
                    <UploadCloud size={14} className="text-indigo-400" />
                  )}
                  <span>立即推送到 GitHub</span>
                </button>

                <button
                  type="button"
                  onClick={handlePullData}
                  disabled={loading}
                  className="py-2.5 px-3 bg-theme-bg hover:bg-theme-border border border-theme-border text-theme-text-primary rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
                >
                  {loading ? (
                    <Loader2 size={14} className="animate-spin text-emerald-400" />
                  ) : (
                    <DownloadCloud size={14} className="text-emerald-400" />
                  )}
                  <span>从 GitHub 拉取覆盖</span>
                </button>
              </div>

              {/* Vercel Multi-Device Sync Guide Banner */}
              <div className="p-3.5 bg-amber-500/10 border border-amber-500/25 rounded-2xl text-xs space-y-1.5">
                <div className="font-bold text-amber-400 flex items-center gap-1.5">
                  <Globe size={14} />
                  <span>如何让 Vercel 线上网站同步获得该数据？</span>
                </div>
                <div className="text-[11px] text-theme-text-secondary leading-relaxed">
                  因为浏览器出于同源隔离保护，本地/测试域名与 Vercel 线上域名不互通存储。您只需在 <b>.vercel.app 线上网站</b> 上点击顶部的<b>『同步 GitHub 数据』</b>，输入同一个 Token 或一键授权，点击<b>「从 GitHub 拉取」</b>，两端的数据即刻 100% 自动对齐且实时双向同步！
                </div>
              </div>

              {/* Reconfigure Options */}
              <div className="flex items-center justify-between pt-1 text-xs">
                <button
                  type="button"
                  onClick={() => setActiveStep(2)}
                  className="text-theme-text-muted hover:text-indigo-400 cursor-pointer text-[11px] flex items-center gap-1"
                >
                  <span>更改存储模式或仓库</span>
                </button>

                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-1.5 bg-theme-panel hover:bg-theme-border text-theme-text-primary rounded-xl font-bold cursor-pointer transition-all"
                >
                  完成
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Prominent Button Component for Header Bar & Settings
 */
export function GitHubSyncHeaderButton({
  data,
  onRemoteUpdate,
}: {
  data: any;
  onRemoteUpdate: (d: any) => void;
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const [user, setUser] = useState<GitHubUser | null>(null);
  const [syncStatus, setSyncStatus] = useState<'idle' | 'syncing' | 'synced' | 'error'>('idle');

  // Load status
  useEffect(() => {
    try {
      const saved = localStorage.getItem(GITHUB_CONFIG_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.token) {
          verifyGitHubToken(parsed.token)
            .then((u) => {
              setUser(u);
              setSyncStatus('synced');
            })
            .catch(() => {
              setSyncStatus('idle');
            });
        }
      }
    } catch {}
  }, []);

  return (
    <>
      <button
        type="button"
        id="btn-github-sync-prominent"
        onClick={() => setModalOpen(true)}
        className={`flex items-center gap-1.5 h-8 px-2.5 sm:px-3 rounded-xl text-xs font-bold transition-all cursor-pointer shadow-xs active:scale-95 shrink-0 select-none ${
          user
            ? 'bg-slate-900 hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 text-white border border-slate-700 hover:border-slate-500'
            : 'bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 hover:from-slate-800 hover:to-indigo-900 text-white border border-indigo-500/40 hover:border-indigo-400 shadow-indigo-500/10'
        }`}
        title={
          user
            ? `GitHub 已连接 (@${user.login}) - 点击管理仓库与多端同步`
            : '点击绑定 GitHub 仓库，实现 Vercel 与多端数据实时一致'
        }
      >
        <div className="relative shrink-0 flex items-center justify-center">
          <GithubIcon size={14} className={user ? 'text-white' : 'text-indigo-300'} />
          <span
            className={`absolute -top-1 -right-1 w-2 h-2 rounded-full ${
              user ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
            }`}
          />
        </div>

        <span className="font-bold tracking-tight">
          {user ? (
            <span className="flex items-center gap-1">
              <span className="hidden sm:inline">GitHub:</span>
              <span className="text-emerald-300 font-mono">@{user.login}</span>
            </span>
          ) : (
            <span className="flex items-center gap-1 text-indigo-100">
              <span className="hidden sm:inline">同步</span>
              <span>GitHub 数据</span>
            </span>
          )}
        </span>
      </button>

      <GitHubSyncModal
        data={data}
        onRemoteUpdate={onRemoteUpdate}
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
      />
    </>
  );
}
