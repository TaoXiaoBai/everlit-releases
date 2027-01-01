# 《长明》3.0.0-rc.5 开服说明

**请用 RC.5 客户端配 RC.5 服务端。** 两端都包含 Packet Fixer。请先备份世界、玩家、队伍和任务数据，在新的空目录安装并开新世界，保留旧实例。不要把旧模组或配置覆盖到新目录，保留正版验证。

## 下载专服安装包

从 [RC.5 发布页](https://github.com/TaoXiaoBai/everlit-releases/releases/tag/v3.0.0-rc.5) 下载下面两个文件，放在同一目录。服务端 ZIP 里有安装脚本、配置和模组清单。安装时会联网下载游戏和模组。

- [Everlit-3.0.0-rc.5-server.zip](https://github.com/TaoXiaoBai/everlit-releases/releases/download/v3.0.0-rc.5/Everlit-3.0.0-rc.5-server.zip)
- [Everlit-3.0.0-rc.5-server.zip.sha256](https://github.com/TaoXiaoBai/everlit-releases/releases/download/v3.0.0-rc.5/Everlit-3.0.0-rc.5-server.zip.sha256)

给玩家发[同版客户端 ZIP](https://github.com/TaoXiaoBai/everlit-releases/releases/download/v3.0.0-rc.5/Everlit-3.0.0-rc.5.zip)和[客户端校验文件](https://github.com/TaoXiaoBai/everlit-releases/releases/download/v3.0.0-rc.5/Everlit-3.0.0-rc.5.zip.sha256)。请让玩家直接导入客户端 ZIP，专服包留给服主。

## 首次安装

1. 在服务器上准备 64 位 Java 17、Python 3.11 或更高版本。用 `java -version` 和 `python3 --version` 确认版本。Windows 可用 `py -3.11` 替换下文的 `python3`。使用普通用户权限。
2. 在两个文件所在的目录运行 `sha256sum -c Everlit-3.0.0-rc.5-server.zip.sha256`。Windows PowerShell 可运行 `Get-FileHash -Algorithm SHA256 .\Everlit-3.0.0-rc.5-server.zip`，与校验文件逐字比对。校验一致后把专服 ZIP 解压到新的空目录。
3. 进入含本文件和 `everlit_server.py` 的目录，运行 `python3 everlit_server.py install`。脚本会下载并校验 Forge 和 packwiz 安装器，按清单安装专服及双端模组。安装期间临时使用本机回环地址提供清单，无需开放该端口。看到「专服模组校验通过 199」后继续。以后可用 `python3 everlit_server.py verify` 复查。
4. 阅读 [Minecraft EULA](https://aka.ms/MinecraftEULA)。自行决定接受后，在专服目录创建纯文本文件 `eula.txt`，单独写一行 `eula=true`。请勿分发自己的同意记录。
5. 运行 `python3 everlit_server.py start`。首次建世界较慢。看到 `Done` 后，在控制台执行 `whitelist on` 和 `whitelist add 玩家名`，再允许玩家连接默认的 TCP 25565 端口。保留正版验证，RCON 默认关闭。停服输入 `stop`，等各维度保存完成后再退出。

## 第一天选择难度

全服共用一个选择。请让有二级权限的管理员进游戏，输入 `/everlit_tier`，和队友商量后再选。未选择时按标准档运行。首日只累计有人在线的 24,000 刻，登记首塔后也不能再改选。

**旅人和专家一经确认就不能撤销。** 旅人立即生效。要开专家档，可以在界面确认，也可以由管理员在游戏里执行 `/everlit_expert start`。看到等待重启的提示后，收好在制品，正常停服再启动。重进后用 `/everlit_expert` 核对规则和配方。只让玩家重连或执行 `/reload` 都不会切换配方。

## 调整和预生成

- 默认视距 8、模拟距离 6，见 `server.properties`。启动内存写在 `user_jvm_args.txt`，初始 2 GiB，上限 8 GiB。给系统、堆外和备份留出空间。请勿在只剩 8 GiB 的主机上直接给 Java 全部分配。
- 随包的 `server.properties` 另有三项和原版默认不同。`allow-flight=true`：包里有喷气背包和滑翔类装备，关着会把正常飞行的玩家当成作弊踢出去；它不是给玩家飞行权限。`max-tick-time=180000`：单刻卡住超过三分钟才判定死机并自动关服，原版是一分钟，大型整合包第一次生成地形时容易误判。`sync-chunk-writes=false`：存区块不等硬盘写完，减少卡顿；代价是断电或强杀进程时，最后几秒的改动可能丢失，正常关服不受影响。
- `user_jvm_args.txt` 里除了内存，还有一组 G1 回收器参数，目的是让每次回收的停顿短一些。只改前两行的内存大小即可。主机内存充裕时，把 `-Xms` 改成和 `-Xmx` 一样大，可以避免运行中途扩堆。这组参数在启动测试里用过，没有在多人长时间运行下对比过效果。
- 包里带了 Neruina：某一个生物或机器在运行中出错时，它会停掉那一个并在聊天栏和日志里报出位置，而不是让整个服崩溃重启。看到这类提示请记下坐标和日志，再决定是修还是拆。它不能挽救启动阶段的崩溃。
- 用 Forge 自带命令，在专服控制台先运行 `forge generate 0 80 0 64 minecraft:overworld` 试跑。三个坐标应换成实际出生点附近的位置，64 是区块数。游戏内管理员在命令前加斜杠。分批执行，每批结束检查内存、磁盘和每刻耗时。不要同时开多个维度的大范围任务。
- 每个 FTB 队伍登记一个殖民地，由一位队员建城，其他成员在市政厅获授权。服主管理队伍与殖民地对应表。MineColonies 地主和 FTB 队长是两套权限，换队不自动转移殖民地。此项是服规。
- 默认不装 Simple Voice Chat。若服主需要近距离语音，先在测试实例给两端安装匹配当前 Minecraft、Forge 的同一版，单独配置 UDP 端口、代理转发和防火墙，再由两名玩家实际试通话。选装后与原清单不同，校验会报告额外模组。

## 备份、升级和排错

- 每次从上述 start 入口启动已有世界前，自动将世界保存到 `backups/everlit-时间.zip` 并检查压缩包。备份失败会停止启动。不要同时启动两个进程。备份不自动删除，请定期离机复制、核对剩余空间。长期不停机请另排维护窗口，先正常停服再备份。另存配置、白名单、权限和日志。
- 恢复备份时先停服，在新目录里安装与备份完全相同版本的服务端，保留备份原件。旧版本的世界请在原版本中恢复。不要把旧 mods、kubejs 或整套 config 覆盖到新版本。
- `python3 everlit_server.py verify` 会逐个核对服务端模组文件名及摘要。下载失败时检查 Forge Maven、GitHub、Modrinth 和 CurseForge 的网络，核对安装器文件，换干净目录重试。如果主机限制 Forge Maven 下载，可以把从 [Forge 官方页面](https://files.minecraftforge.net/net/minecraftforge/forge/index_1.20.1.html) 正常取得的 1.20.1-47.4.10 安装器放在本目录，命名为 `forge-installer.jar`。安装入口会检查同一摘要。不要关闭正版验证或跳过摘要核对。
- 客户端提示 `Payload may not be larger than 1048576 bytes`，先核对两端是否都是 RC.5，是否都有 Packet Fixer 和随包的 `config/packetfixer.properties`。仍失败时保留两端日志，无需删除存档。
- 进服报模组表不一致先比对两端版本和额外模组。启动提示 Java 版本错误先查 PATH。卡住或崩溃先看 `logs/latest.log`、`logs/kubejs/server.log` 和 `crash-reports`。提交日志前遮去地址、个人信息与密钥。
