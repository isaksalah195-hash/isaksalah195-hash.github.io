# 山西工程技术学院 · 工小书校园漫游（SXIT Campus Explorer）

基于 map3d 二次开发的山西工程技术学院（阳泉校区）第三人称 3D 校园漫游：操控吉祥物「工小书」步行、奔跑、二段跳与飞行，游览全校教学楼、宿舍、食堂、体育场与地质文化园，支持昼/黄昏/夜景切换、校园集章寻宝、搭乘观光车与 2D 全景地图导航。

- **在线体验**：部署后见本仓库 About 栏 / Settings → Pages 中的 `github.io` 网址
- **本地运行**：`npm ci && npm run dev`，打开 `http://localhost:5173/explore.html`
- **离线单文件**：`npm run build:explore` → `dist/explore-offline.html`（双击即可打开）
- **场景重建**：Blender 4.5 执行 `blender -b --factory-startup -P blender/scripts/campus.py`

> [!NOTE]
> 建筑外廓来自 OpenStreetMap（© OpenStreetMap contributors，ODbL），高程来自 Terrarium 瓦片，楼层与细部为参考估算，标注 [待核实] 的内容未经实测。校名、校徽与吉祥物「工小书」相关权利归山西工程技术学院所有。
>
> 公开网址只发布校园漫游页（`explore.html`）。原 map3d 编辑器（`index.html`）依赖付费的 Cloudflare 服务，不在此部署。

---

<p align='center'>
<h1 align='center'>🗺️ map3d</h1>
<p align='center'>Generate a real world 3D map</p>
</p>

<p align='center'>
<a href="https://map.fleet.im/">Visit Website</a> · <a href="https://github.com/cartesiancs/map3d/issues">Report Bugs</a>
</p>

![img](./.github/screenshot.png)

## About The Project

This is a 3D building mapping service implemented with [React-Three-Fiber](https://github.com/pmndrs/react-three-fiber). It allows exporting as a GLB file, and all features are free to use. Based on this project, various functionalities such as **digital twin**, **drone surveying**, and **GPS markers** can be implemented.

The map files are based on OpenStreetMap data.

> [!IMPORTANT]
> 📢 <strong>This project cannot guarantee the accuracy of the data.</strong> Since it uses OpenStreetMap data, some height values may be missing or incorrectly recorded. To address this issue, an option will be added in the future to allow users to manually correct the data.

## Roadmap

- [x] Create 3D Buildings
- [x] Create Roads
- [x] Export GLB
- [ ] Building Texture
- [x] Height Customization
- [x] Edit mode: reshape buildings in 3D (Blender-style tools), move, remove or add them, reviewed before they go live
- [ ] Material
- [x] Heightmap

## Demo

https://github.com/user-attachments/assets/1b61c2f8-dcf9-40bb-9804-59f6a74594dc

## Contributors

Hyeong Jun Huh [(GitHub)](https://github.com/DipokalLab)

## License

MIT License
