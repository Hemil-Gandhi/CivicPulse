import mongoose, { Schema } from 'mongoose';

export const baseSchemaOptions = {
  timestamps: true,
  versionKey: false,
  minimize: false,
  toJSON: {
    virtuals: true,
    transform: (_doc: unknown, ret: Record<string, unknown>) => {
      ret['id'] = String(ret['_id']);
      delete ret['_id'];
      delete ret['__v'];
      return ret;
    },
  },
} as const;

export const geoPointSchema = new Schema(
  {
    type: { type: String, enum: ['Point'], default: 'Point', required: true },
    coordinates: {
      type: [Number],
      required: true,
      validate: {
        validator: (value: number[]) =>
          Array.isArray(value) && value.length === 2 && value.every((item) => Number.isFinite(item)),
        message: 'GeoJSON coordinates must be [longitude, latitude].',
      },
    },
  },
  { _id: false },
);

export const polygonSchema = new Schema(
  {
    type: { type: String, enum: ['Polygon'], default: 'Polygon', required: true },
    coordinates: { type: [[[Number]]], required: true },
  },
  { _id: false },
);

export const workingCalendarSchema = new Schema(
  {
    days: { type: [Number], default: [1, 2, 3, 4, 5, 6] },
    startMinute: { type: Number, default: 540, min: 0, max: 1439 },
    endMinute: { type: Number, default: 1080, min: 1, max: 1440 },
    timezone: { type: String, default: 'Asia/Kolkata' },
  },
  { _id: false },
);

export const objectId = () => new mongoose.Types.ObjectId();
