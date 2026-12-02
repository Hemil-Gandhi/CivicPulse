import mongoose, { Schema, type InferSchemaType } from 'mongoose';

const counterSchema = new Schema(
  {
    key: { type: String, required: true, unique: true },
    seq: { type: Number, default: 0 },
  },
  { versionKey: false },
);

export type CounterDoc = InferSchemaType<typeof counterSchema> & { _id: mongoose.Types.ObjectId };
export const Counter = mongoose.model('Counter', counterSchema);

export async function nextSequence(key: string): Promise<number> {
  const counter = await Counter.findOneAndUpdate(
    { key },
    { $inc: { seq: 1 } },
    { new: true, upsert: true, setDefaultsOnInsert: true },
  ).lean();
  return counter?.seq ?? 1;
}
