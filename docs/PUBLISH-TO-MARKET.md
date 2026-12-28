# 发布到 DSH 插件市场（awesome-dsh-plugin → dshmarket）

本仓库根目录即 `dist-github/` 的内容，GitHub 仓库地址：

https://github.com/lightchaser211/dsh-zhihu-digest

插件市场的收录数据源是
[awesome-dsh-plugin](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin)：
向它提交一个 `data/plugins/lightchaser211__dsh-zhihu-digest.yml` 的 PR，
合并后 [dshmarket](https://github.com/dsh-market/dsh-market) 和插件市场会自动同步。
不需要单独向 dshmarket 提 PR。

## 0. 前置

需要一个 GitHub 账号。仓库已经按用户名 `lightchaser211` 配置好，
`package.json` 里的 `repository`、`homepage`、`bugs` 都指向
`https://github.com/lightchaser211/dsh-zhihu-digest`。

如果还没安装 Git，可以安装 Git for Windows，或直接用 GitHub Desktop /
GitHub 网页上传文件。

## 1. 创建 GitHub 公开仓库并上传本目录

先在 GitHub 创建一个名为 `dsh-zhihu-digest` 的 **Public** 仓库
（不要勾选添加 README，避免和仓库里的 README 冲突），然后把
`dist-github/` 里的**全部内容**上传到仓库根目录
（注意：不是上传 `dist-github` 文件夹本身）。

用 Git 命令的方式：

```powershell
git init
git add .
git commit -m "release: v2.6.0"
git branch -M main
git remote add origin https://github.com/lightchaser211/dsh-zhihu-digest.git
git push -u origin main
git tag -a v2.6.0 -m "v2.6.0"
git push origin v2.6.0
```

## 2. 给仓库加 topic

在 GitHub 仓库页面右侧 About 区域，添加 topic `dsh-plugin`
（这也是收录的硬性要求）。

## 3. 等仓库创建满 24 小时

awesome-dsh-plugin 的自动检查要求仓库创建满 1 天。刚建好的仓库提交 PR 会被
CI 拒绝；等一天后再提交，或先把其他步骤（npm、Release）做好。

## 4. 可选但推荐：发布到 npm

发布 npm 包能让市场显示下载量，安装时也不需要构建。先确认：

- `package.json` 的 `name` 是 `dsh-zhihu-digest`（已在用）
- `repository` 字段指回 `https://github.com/lightchaser211/dsh-zhihu-digest`
  （已配置）
- 已 `npm login`

```powershell
npm publish
```

注意：发布后 npm 有时会有几分钟到几小时的同步延迟；24 小时内发布的新版本
可能不会被 `dsh plugin add` 默认解析到。立刻安装测试时请指定版本号：
`dsh plugin add dsh-zhihu-digest@2.6.0`。

## 5. 向 awesome-dsh-plugin 提交 PR

1. 打开 https://github.com/awesome-dsh-plugin/awesome-dsh-plugin
2. 点击 Fork，fork 到 `lightchaser211`
3. 在你的 fork 里新增文件：
   `data/plugins/lightchaser211__dsh-zhihu-digest.yml`
4. 文件内容：

```yaml
url: https://github.com/lightchaser211/dsh-zhihu-digest
name: lightchaser211/dsh-zhihu-digest
category: tools
description:
  en: Reads Zhihu collections and followed columns of yourself or public users after login, lets you select specific articles, whole collections or columns, and generates evidence-checked brief, normal or detailed reading reports with citation-based Q&A, report cleanup and built-in content-safety review.
  zh: 连接知乎账号后读取自己或指定用户的公开收藏夹与关注专栏，勾选具体文章、整夹或专栏，生成精简、正常或详尽的阅读报告，支持引用文章问答、历史报告清理与内容安全审核。
```

文件名必须是 `data/plugins/lightchaser211__dsh-zhihu-digest.yml`。

不要修改两个 README（它们会自动生成），也不要添加无关文件。
提交 PR 后等待 CI 和人工审核；如果需要修改，直接在同一分支推送即可。

## 6. 本地验证（在另一台/干净 profile）

提交 PR 前后都可以用命令验证安装：

```powershell
dsh plugin add dsh-zhihu-digest@2.6.0
```

如果 npm 未发布，也可以直接从 GitHub 安装（视 DSH 版本支持情况）：
`dsh plugin add lightchaser211/dsh-zhihu-digest`。

## 7. 发布后

- 插件市场页面由 awesome-dsh-plugin 的合并自动触发重建，不需要再操作。
- 以后更新版本只需推 GitHub / 发新 npm 版本；本仓库的 `screenshots.json` 和
  `assets/` 里的截图也可以直接更新。
- 有反馈时，插件面板底部的「功能反馈」会显示作者知乎 ID 和反馈模板，也可以
  用 GitHub Issues。
