# VaultChain Demo 视频分镜

录制环境：https://vaultchain.asia（HashKey 测试网），Chrome + MetaMask。
角色（MetaMask 账户名）：卖家 A = seller（0xF3C8…3eB32），买家 B = buyer（0x8633…69B7C），金库员 V = admin（0xdc83…9CcF4）。
每次 MetaMask 签名或交易都由你本人点确认；我负责操作页面和录屏。
字幕用中文，每段开头加一张标题卡。预计成片 8–10 分钟。

| # | 段落 | 画面 | 账户 | 约时长 |
|---|---|---|---|---|
| 1 | 逛网站 | 首页 → Market（在售卡、高于/低于公允价）→ 卡片详情（价格走势、成交记录）→ 卡图倾斜、ⓘ 提示、改出价押金重算 | 未连接 | 60 s |
| 2 | 手机浏览 | 切到手机尺寸：首页、Market、详情、底部导航 | 未连接 | 20 s |
| 3 | 钱包和测试币 | Connect → MetaMask；切 Sepolia 出现提示，切回测试网；领 10,000 测试 USDC | A | 45 s |
| 4 | 金库入库 + 一口价 | 非金库员登记被拒；V 入库铸 NFT 给 A；A 在 My cards 看到；A 挂一口价；B Buy now；卡到 B 名下 | B → V → A → B | 90 s |
| **5** | **实物卡托管成交 → 入库铸 NFT（新增重点）** | 见下方详细分镜 | A / B / V | 180 s |
| 6 | 验货不通过 | 另一单 V 点 Fail → Disputes 列表 | V | 20 s |
| 7 | 出价、还价 | B 出 $350 → A 还价 $390 → B 按 $390 签单 | B / A | 45 s |
| 8 | 卡换卡 | B 用手上的实物卡换 A 的金库 Venusaur，系统算差价和押金 | B / A | 40 s |
| 9 | 我的资产 | Redeem slab 填地址 → RedeemLocked → Cancel redemption；My cards 只看到自己的卡 | B | 40 s |

## 第 5 段详细分镜：卡在卖家手里 → 签约 → 寄到金库 → 验货 → 铸 NFT

| 镜头 | 画面 | 账户 | 字幕 |
|---|---|---|---|
| 5.1 | 卖家 Sell → "A slab I hold"，填卡种、评级公司、证书号、价格，挂出（只签名，不花 gas） | A | 卡还在卖家手里，先挂单 |
| 5.2 | 买家打开挂单，选 "Keep in vault"，看到押金，点 "Buy with escrow" 签名 | B | 买家下托管单：验货后卡留在金库，拿 NFT |
| 5.3 | 订单页显示"等卖家签字" → 卖家 "Countersign & create" → 订单详情：价格、双方押金、截止时间 | B → A | 双方签字，托管合约在链上成立 |
| 5.4 | 卖家交押金 → 买家交押金 → 订单 "Locked" | A → B | 双方押金锁进合约 |
| 5.5 | 卖家填运单号，"Mark as shipped"，订单变 "Inspecting" | A | 卖家把实物寄到金库，链上只存运单号哈希 |
| 5.6 | 金库员后台待验货列表 → 核对证书号 → "Pass" | V | 卡到金库，金库员验货通过 |
| 5.7 | 买家 "Pay the full price" → 订单 6 步全部打勾 "Deal done" | B | 买家付全款，交易完成 |
| 5.8 | **买家 My cards 出现新铸的 NFT：卡名、评级公司、证书号与挂单一致**；可打开浏览器看 NFT 铸造交易（0x0 → B） | B | 金库为这张实物卡铸出 NFT，归买家所有 |
| 5.9 | 双方提现：卖家拿到售价扣 1% 手续费 + 押金；买家取回押金 | A / B | 押金退回，结算完毕 |

## 录制前要准备的

- Chrome 打开并登录 Claude in Chrome 扩展；MetaMask 解锁，A/B/V 三个账户都在。
- A、B 有足够测试 USDC 和 HSK gas。
- 第 5 段用一张新证书号，确认修复后的 BUG-07（NFT 带证书号）在画面里可见。
- 安装 ffmpeg（剪辑、拼接、加字幕用）。
