export type ReferenceImage = {
  id: string;
  name: string;
  dataUrl: string;
  type: string;
  createdAt: string;
  /** 可选备注;旧数据无此字段,完全兼容。 */
  note?: string;
};

export type Character = {
  id: string;
  name: string;
  species: string;
  description: string;
  tags: string[];
  colors: string[];
  images: ReferenceImage[];
  createdAt: string;
  updatedAt: string;
  /** 可选封面图 ID;未设置时默认用第一张。 */
  coverImageId?: string;
};
