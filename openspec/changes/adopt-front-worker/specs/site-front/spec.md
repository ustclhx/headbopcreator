## ADDED Requirements

### Requirement: www 归到主域

`www.headbopcreator.com` 上的页面、爬虫文件与接口 SHALL 由前置以 301 转到 `headbopcreator.com` 的同一路径与查询串，MUST NOT 在 www 上返回页面内容。

#### Scenario: 打开 www 的定价页

- **WHEN** 访客打开 `https://www.headbopcreator.com/pricing?a=1`
- **THEN** 收到 301，目标是 `https://headbopcreator.com/pricing?a=1`

### Requirement: 爬虫抓取由前置上报

前置 SHALL 在返回响应之后，把文档列出的 AI 与搜索爬虫对公开地址的抓取连同最终状态码报给 pvuv。上报 MUST NOT 推迟或改变响应；没有录入 `PVUV_INGEST_TOKEN` 时 MUST 跳过。生产发布在缺少这个密钥时 SHALL 在改动线上之前停止。

#### Scenario: 爬虫抓取预渲染页

- **WHEN** GPTBot 抓取首页
- **THEN** 响应照常返回，后台报出路径 `/` 与状态 200，不带查询串

#### Scenario: 上报失败

- **WHEN** pvuv 不可用或超时
- **THEN** 爬虫收到的响应不受影响

### Requirement: 示例视频可拖动

`/examples` 下的视频 SHALL 支持分段读取，返回 206 与正确的范围，浏览器可以跳到任意位置播放。

#### Scenario: 请求一段视频

- **WHEN** 浏览器带 `Range: bytes=100-199` 请求示例视频
- **THEN** 返回 206、`Content-Range` 从 100 到 199，正文 100 字节

### Requirement: 首页脚本不带登录客户端

首页 SHALL NOT 下载登录客户端与定价页组件，脚本合计 MUST 不超过 340,000 B（gzip）。

#### Scenario: 构建

- **WHEN** 首页脚本合计超过上限
- **THEN** 构建失败并写出实际大小
