# 工小书校园漫游

[在线体验](https://isaksalah195-hash.github.io/gongxiaoshu/)

这是山西工程技术学院校园三维漫游的交互演示，校园建筑和高度含参考估算。源代码在 source 目录，源自 [cartesiancs/map3d](https://github.com/cartesiancs/map3d)，沿用 MIT 许可证，见 source/LICENSE。建筑、地形及角色仅供参考，部分细节尚待核实。

## 本地构建

进入 source 目录，执行 npm ci，随后执行 npm run dev，在本机打开 /explore.html。执行 npm run build:explore 可制作离线单文件。重建模型需要 Blender 和缓存的校园数据，详见 source/campus/README.zh-CN.md 与 source/blender/scripts。

## 第三方数据与标识

地图数据 © OpenStreetMap contributors，遵循 ODbL。ESA WorldCover 2021 v200，CC BY 4.0，项目裁剪了阳泉周边并用作参考分布。地形高程来自 Terrain Tiles。材质来自 Poly Haven，遵循 CC0。校徽、校名和工小书角色仅用于本项目展示，其权利与使用授权需另行核实，不因代码许可自动授权。用户提供的原始航拍视频、照片和个人文件未上传。
