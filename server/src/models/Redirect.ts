import mongoose, { Schema } from "mongoose";
import { IRedirect } from "../../../shared/types/IRedirect.js";

export interface IRedirectDocument extends Omit<IRedirect, "_id"> {
  _id: mongoose.Types.ObjectId;
}

const RedirectSchema = new Schema<IRedirectDocument>(
  {
    slug: { type: String, required: true, unique: true, trim: true, lowercase: true },
    targetUrl: { type: String, required: true, trim: true },
    projectId: { type: Number, required: true, index: true },
    title: { type: String, trim: true },
    clicks: { type: Number, default: 0 },
    lastClickAt: { type: Date },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

export default mongoose.model<IRedirectDocument>("Redirects", RedirectSchema);
