import { McpServer } from "@modelcontextprotocol/sdk/server/mcp";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio";
import { z } from "zod";
import sharp from "sharp";
import path from "path";
import fs from "fs";

// --- サーバーの基本設定 ---
const server = new McpServer({
  name: "image-editor-mcp",
  version: "1.0.0",
  capabilities: {
    tools: {}, // このサーバーはツール機能を提供します
  },
});

// --- コマンドライン引数から画像フォルダのパスを取得 ---
// 例: node build/index.js /path/to/your/images
const imageFolderPath = process.argv[2];
if (!imageFolderPath || !fs.existsSync(imageFolderPath)) {
  console.error(
    "エラー: サーバー起動時に有効な画像フォルダのパスを指定してください。"
  );
  process.exit(1);
}

// --- ユーティリティ関数 ---
// ファイルパスの安全性を確認し、絶対パスを生成する
const getSafeImagePath = (relativePath: string): string => {
  const absolutePath = path.resolve(imageFolderPath, relativePath);
  // パストラバーサル攻撃を防ぐため、パスが指定されたフォルダ内にあることを確認
  if (!absolutePath.startsWith(path.resolve(imageFolderPath))) {
    throw new Error("指定されたパスは許可されていません。");
  }
  if (!fs.existsSync(absolutePath)) {
    throw new Error(`ファイルが見つかりません: ${relativePath}`);
  }
  return absolutePath;
};

// --- ツールの定義 ---

// 1. 画像の明るさを調整するツール
server.tool(
  "adjust_brightness",
  "画像の明るさを調整します。factorが1.0より大きいと明るく、小さいと暗くなります。",
  {
    filePath: z
      .string()
      .describe(
        "画像フォルダ内の編集したい画像のファイルパス。例: 'photo.jpg'"
      ),
    factor: z
      .number()
      .min(0)
      .max(10)
      .describe("明るさの係数。例: 1.5 (明るく), 0.8 (暗く)"),
  },
  async ({ filePath, factor }) => {
    try {
      const imagePath = getSafeImagePath(filePath);
      const tempPath = `${imagePath}.tmp`;

      await sharp(imagePath).modulate({ brightness: factor }).toFile(tempPath);

      // 元のファイルを置き換え
      fs.renameSync(tempPath, imagePath);

      return {
        content: [
          {
            type: "text",
            text: `${filePath} の明るさを ${factor}倍に調整しました。`,
          },
        ],
      };
    } catch (error: any) {
      return {
        content: [
          { type: "text", text: `エラーが発生しました: ${error.message}` },
        ],
        isError: true,
      };
    }
  }
);

// 2. 画像をトリミングするツール
server.tool(
  "crop_image",
  "指定された領域で画像をトリミング（切り抜き）します。元の画像の比率は維持されません。",
  {
    filePath: z
      .string()
      .describe("画像フォルダ内の編集したい画像のファイルパス。"),
    left: z.number().int().min(0).describe("切り抜き領域の左上のX座標。"),
    top: z.number().int().min(0).describe("切り抜き領域の左上のY座標。"),
    width: z.number().int().min(1).describe("切り抜き領域の幅。"),
    height: z.number().int().min(1).describe("切り抜き領域の高さ。"),
  },
  async ({ filePath, left, top, width, height }) => {
    try {
      const imagePath = getSafeImagePath(filePath);
      const tempPath = `${imagePath}.tmp`;

      await sharp(imagePath)
        .extract({ left, top, width, height })
        .toFile(tempPath);

      fs.renameSync(tempPath, imagePath);

      return {
        content: [
          {
            type: "text",
            text: `${filePath} を指定された範囲でトリミングしました。`,
          },
        ],
      };
    } catch (error: any) {
      return {
        content: [
          { type: "text", text: `エラーが発生しました: ${error.message}` },
        ],
        isError: true,
      };
    }
  }
);

// 3. 画像を軽量化（圧縮）するツール
server.tool(
  "compress_image",
  "画像の品質を調整して軽量化（圧縮）します。品質は1から100の間で指定します。",
  {
    filePath: z
      .string()
      .describe("画像フォルダ内の編集したい画像のファイルパス。"),
    quality: z
      .number()
      .int()
      .min(1)
      .max(100)
      .describe("JPEG品質（1-100）。数値が低いほど圧縮率が高くなります。"),
  },
  async ({ filePath, quality }) => {
    try {
      const imagePath = getSafeImagePath(filePath);
      const tempPath = `${imagePath}.tmp`;

      await sharp(imagePath).jpeg({ quality }).toFile(tempPath);

      fs.renameSync(tempPath, imagePath);

      return {
        content: [
          {
            type: "text",
            text: `${filePath} を品質${quality}で圧縮しました。`,
          },
        ],
      };
    } catch (error: any) {
      return {
        content: [
          { type: "text", text: `エラーが発生しました: ${error.message}` },
        ],
        isError: true,
      };
    }
  }
);

// --- サーバーの起動 ---
async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  // console.errorはクライアントに影響を与えずにログ出力できる
  console.error("画像編集MCPサーバーがSTDIO上で起動しました。");
  console.error(`対象フォルダ: ${path.resolve(imageFolderPath)}`);
}

main().catch((error) => {
  console.error("サーバーの起動中に致命的なエラーが発生しました:", error);
  process.exit(1);
});
