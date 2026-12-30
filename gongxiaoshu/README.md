# 工小书校园漫游

[在线体验](https://isaksalah195-hash.github.io/gongxiaoshu/)

这是山西工程技术学院校园三维漫游的交互演示，校园建筑和高度含参考估算。源代码在 source 目录，源自 [cartesiancs/map3d](https://github.com/cartesiancs/map3d)，沿用 MIT 许可证，见 source/LICENSE。建筑、地形及角色仅供参考，部分细节尚待核实。

## 手机与电脑

手机左下摇杆移动，推至外圈奔跑。单指转向，双指缩放。右上角的名录可前往图书馆等地点，菜单可打开航拍、集章和角色展示。电脑使用 WASD、Shift、空格、F、Q。可从操作说明或手机菜单查看离线状态。访问[二维轻量版](https://isaksalah195-hash.github.io/gongxiaoshu/?lite=1)无需 WebGL 2。

在支持 Service Worker 和 Cache Storage 的 HTTPS 浏览器中，完整进入三维场景且显示离线就绪后，可用同一浏览器和原网址重开。清理站点数据、浏览器回收空间或使用隐私模式可能需要再次下载。集章记录按设备、浏览器和站点分别保存。

## 重新发布

执行 npm run build:explore 后，运行 node tests/explore/web.mjs 生成 dist/pages。再执行 node tests/explore/pages.mjs 可生成与 GitHub 实际发布一致的 dist/github 目录。需要本机 FFmpeg，可用 FFMPEG 环境变量指定可执行文件。将 dist/pages 下的全部文件保留子目录原样托管在同一个 HTTPS 目录下，确保 sw.js 使用 JavaScript 类型。离线单文件 dist/explore-offline.html 保留原始分辨率贴图，可在电脑上直接打开。

## 本地构建

进入 source 目录，执行 npm ci，随后执行 npm run dev，在本机打开 /explore.html。执行 npm run build:explore 可制作离线单文件。重建模型需要 Blender 和缓存的校园数据，详见 source/campus/README.zh-CN.md 与 source/blender/scripts。

## 在线备用站

[在 Wix 打开备用站](https://headless-noxyjdupnsv-haoxuanma735-140c.wix-site-host.com/)。运行 node tests/explore/wix.mjs 可从 dist/pages 生成独立的 dist/wix 分发目录。解码脚本与 WASM 嵌入页面，三维模型从同站点读取。Wix 的系统标识占用底部空间，备用站只提供在线入口。需要断网重开时，请先在 GitHub 主站完整加载一次或使用离线单文件。

## 第三方数据与标识

地图数据 © OpenStreetMap contributors，遵循 ODbL。ESA WorldCover 2021 v200，CC BY 4.0，项目裁剪了阳泉周边并用作参考分布。地形高程来自 Terrain Tiles。材质来自 Poly Haven，遵循 CC0。校徽、校名和工小书角色仅用于本项目展示，其权利与使用授权需另行核实，不因代码许可自动授权。用户提供的原始航拍视频、照片和个人文件未上传。
