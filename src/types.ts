export type ReferenceImage = {
  id: string;
  name: string;
  dataUrl: string;
  type: string;
  createdAt: string;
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
};